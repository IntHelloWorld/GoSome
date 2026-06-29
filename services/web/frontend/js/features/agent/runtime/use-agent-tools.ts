import { useCallback, useEffect, useRef } from 'react'
import { useProjectContext } from '@/shared/context/project-context'
import { useEditorManagerContext } from '@/features/ide-react/context/editor-manager-context'
import { useEditorOpenDocContext } from '@/features/ide-react/context/editor-open-doc-context'
import { useFileTreeData } from '@/shared/context/file-tree-data-context'
import { useDetachCompileContext } from '@/shared/context/detach-compile-context'
import { useProjectBlocks } from '@/features/composer/context/project-blocks-context'
import { useComposerCommandsContext } from '@/features/composer/context/composer-commands-context'
import type { Folder } from '@ol-types/folder'
import {
  createEntityInTree,
  deleteInTree,
} from '@/features/file-tree/util/mutate-in-tree'
import { useProjectStructureContext } from '@/features/block-structure'
import {
  COMPOSER_BLOCK_TYPE,
  getComposerIdentityId,
  type ComposerBlock,
} from '@/features/composer/types/composer'
import { findEntityByPath } from '@/features/file-tree/util/path'
import type {
  AgentApplyPatchCall,
  AgentMode,
  AgentOperation,
  AgentOperationOrigin,
  AgentRollbackOperation,
  AgentRollbackOrigin,
  AgentToolCall,
  AgentTurnOrigin,
} from '../types/agent'
import { parseUnifiedPatch } from './apply-patch'
import { applyPatchCallTool } from './tools/apply-patch-call'
import { createDocTool } from './tools/create-doc'
import { deleteBlockTool } from './tools/delete-block'
import { deleteDocTool } from './tools/delete-doc'
import { editSummaryTool } from './tools/edit-summary'
import { insertBlockTool } from './tools/insert-block'
import { readSourceTool } from './tools/read-source'
import { rollbackOperationTool } from './tools/rollback'
import { searchSourceTool } from './tools/search-source'
import { ensureSourceDocumentAccess as ensureSourceDocumentAccessTool } from './tools/source-document-access'
import { createId, normalizePath } from './tools/source-utils'
import { normalizeWriterInsertedParagraphs } from './tools/normalize-writer-paragraphs'
import { loadAgentSkill } from '../skills/skill-registry'
import {
  agentFixableError,
  ERROR_TYPE,
  fatalAgentError,
} from './agent-errors'

const COMPILE_LOG_ERROR_ENTRY_LIMIT = 5
const COMPILE_LOG_WARNING_ENTRY_LIMIT = 5
const COMPILE_LOG_MESSAGE_LIMIT = 500

function truncateText(value: string, maxLength: number) {
  return value.length > maxLength ? `${value.slice(0, maxLength)}...` : value
}

function summarizeCompileEntry(entry: {
  level: string
  file?: string
  line?: number | string | null
  column?: number
  message?: string
  content?: string
}) {
  const line = typeof entry.line === 'number' ? entry.line : undefined
  const message = entry.message ?? entry.content ?? ''
  return {
    level: entry.level,
    ...(entry.file ? { file: entry.file } : {}),
    ...(line !== undefined ? { line } : {}),
    ...(entry.column !== undefined ? { column: entry.column } : {}),
    message: truncateText(message, COMPILE_LOG_MESSAGE_LIMIT),
  }
}

export function useAgentTools(agentMode: AgentMode) {
  const { projectId, projectSnapshot } = useProjectContext()
  const { openDocs, openDocWithId } = useEditorManagerContext()
  const { currentDocument } = useEditorOpenDocContext()
  const compileContext = useDetachCompileContext()
  const {
    fileTreeData,
    dispatchCreateDoc,
    dispatchCreateFolder,
    dispatchDelete,
  } = useFileTreeData()
  const {
    blocksById,
    document: composerDocument,
    buildDocumentFromExtractions,
    saveParagraphSummary,
    saveParagraphSummaryForBlock,
    setParagraphSyncStatus,
    setAutomaticSummaryOrigin,
  } = useProjectBlocks()
  const { dispatchComposerCommand } = useComposerCommandsContext()
  const {
    refetch: refetchProjectStructure,
    invalidateLiveExtraction,
  } = useProjectStructureContext()
  const auditLogRef = useRef<AgentOperation[]>([])
  const currentTurnOriginRef = useRef<AgentTurnOrigin | null>(null)
  const fileTreeDataRef = useRef<Folder | undefined>(fileTreeData)
  const sourceEditedParagraphIdsRef = useRef(new Set<string>())
  const summaryEditedParagraphIdsRef = useRef(new Set<string>())
  const latestComposerDocumentRef = useRef(composerDocument)

  useEffect(() => {
    fileTreeDataRef.current = fileTreeData
  }, [fileTreeData])

  useEffect(() => {
    latestComposerDocumentRef.current = composerDocument
  }, [composerDocument])

  const getSourceEditedParagraphIds = useCallback(
    (operation: AgentOperation) => {
      if (operation.type !== 'patch-doc') {
        return []
      }

      return Object.values(blocksById)
        .filter(block => {
          if (block.type !== COMPOSER_BLOCK_TYPE.PARAGRAPH) {
            return false
          }

          const sourceLinks =
            block.sourceLinks.length > 0
              ? block.sourceLinks
              : [
                  {
                    docId: block.docId,
                    from: block.from,
                    to: block.to,
                  },
                ]

          return sourceLinks.some(link => {
            if (
              !link.docId ||
              link.docId !== operation.docId ||
              link.from === undefined ||
              link.to === undefined
            ) {
              return false
            }

            return operation.from <= link.to && operation.to >= link.from
          })
        })
        .map(block => getComposerIdentityId(block, 'paragraph'))
        .filter((paragraphId): paragraphId is string => !!paragraphId)
    },
    [blocksById]
  )

  const recordAppliedOperationForSyncSettlement = useCallback(
    (operation: AgentOperation) => {
      if (operation.status !== 'applied') {
        return
      }

      if (operation.type === 'update-summary') {
        const block = blocksById[operation.blockId]
        const paragraphId = block
          ? getComposerIdentityId(block, 'paragraph')
          : null
        if (paragraphId) {
          summaryEditedParagraphIdsRef.current.add(paragraphId)
        }
        return
      }

      for (const paragraphId of getSourceEditedParagraphIds(operation)) {
        sourceEditedParagraphIdsRef.current.add(paragraphId)
      }
    },
    [blocksById, getSourceEditedParagraphIds]
  )

  const beginSyncSettlement = useCallback(() => {
    sourceEditedParagraphIdsRef.current.clear()
    summaryEditedParagraphIdsRef.current.clear()
  }, [])

  const beginAgentTurn = useCallback((origin: AgentTurnOrigin) => {
    currentTurnOriginRef.current = origin
    setAutomaticSummaryOrigin(origin)
  }, [setAutomaticSummaryOrigin])

  const endAgentTurn = useCallback(() => {
    currentTurnOriginRef.current = null
    setAutomaticSummaryOrigin(null)
  }, [setAutomaticSummaryOrigin])

  const requireCurrentTurnOrigin = useCallback(() => {
    const origin = currentTurnOriginRef.current
    if (!origin) {
      throw fatalAgentError(
        ERROR_TYPE.AGENT_STATE_CONFLICT,
        'Agent turn origin is not initialized.'
      )
    }
    return origin
  }, [])

  const addCurrentTurnOrigin = useCallback(
    <T extends AgentOperation>(operation: T): T => {
      const origin = requireCurrentTurnOrigin()
      return {
        ...operation,
        origin,
      }
    },
    [requireCurrentTurnOrigin]
  )

  const createRollbackOrigin = useCallback(
    (
      operation: AgentOperation,
      rollbackRunId = createId('run')
    ): AgentRollbackOrigin => {
      const origin = operation.origin
      if (!origin) {
        throw fatalAgentError(
          ERROR_TYPE.AGENT_STATE_CONFLICT,
          'Agent rollback requires an operation origin.'
        )
      }
      return {
        kind: 'agent-rollback',
        sessionId: origin.sessionId,
        turnId: origin.turnId,
        rollbackOfRunId: origin.runId,
        runId: rollbackRunId,
        timestamp: Date.now(),
      }
    },
    []
  )

  const finalizeSyncSettlement = useCallback(async () => {
    const syncedParagraphIds = [...sourceEditedParagraphIdsRef.current].filter(
      paragraphId => summaryEditedParagraphIdsRef.current.has(paragraphId)
    )
    const origin = requireCurrentTurnOrigin()

    sourceEditedParagraphIdsRef.current.clear()
    summaryEditedParagraphIdsRef.current.clear()

    await Promise.all(
      syncedParagraphIds.map(paragraphId =>
        setParagraphSyncStatus(paragraphId, 'synced', { origin })
      )
    )
  }, [requireCurrentTurnOrigin, setParagraphSyncStatus])

  const resolveDocByPath = useCallback(
    (path: string) => {
      const normalized = normalizePath(path)
      const latestComposerDocument = latestComposerDocumentRef.current
      const sourceDocument = Object.values(
        latestComposerDocument.sourceDocuments
      ).find(document => normalizePath(document.path) === normalized)
      if (sourceDocument) {
        return { docId: sourceDocument.docId, path: normalized }
      }

      const latestFileTreeData = fileTreeDataRef.current
      if (!latestFileTreeData) {
        return null
      }

      const match = findEntityByPath(latestFileTreeData, normalized)
      return match?.type === 'doc'
        ? { docId: match.entity._id, path: normalized }
        : null
    },
    []
  )

  const refreshLatestComposerDocument = useCallback(async () => {
    invalidateLiveExtraction()
    const refreshedExtractions = await refetchProjectStructure(undefined, {
      fresh: true,
    })
    if (!refreshedExtractions) {
      return null
    }

    const refreshedDocument = buildDocumentFromExtractions(refreshedExtractions)
    latestComposerDocumentRef.current = refreshedDocument
    return refreshedDocument
  }, [
    buildDocumentFromExtractions,
    invalidateLiveExtraction,
    refetchProjectStructure,
  ])

  const ensureSourceDocumentAccess = useCallback(
    (docId: string, path?: string) =>
      ensureSourceDocumentAccessTool(
        {
          currentDocument,
          openDocs,
        },
        docId,
        path
      ),
    [currentDocument, openDocs]
  )

  const saveAgentParagraphSummary = useCallback(
    async (
      block: ComposerBlock,
      nextSummary: string,
      options?: { origin?: AgentOperationOrigin }
    ) => {
      if (block.type !== COMPOSER_BLOCK_TYPE.PARAGRAPH) {
        throw agentFixableError(
          ERROR_TYPE.MODE_NOT_ALLOWED,
          'Only paragraph summaries can be edited in Writer.'
        )
      }

      await saveParagraphSummaryForBlock(block, nextSummary, options)

      const latestDocument = latestComposerDocumentRef.current
      if (latestDocument.blocks[block.id]) {
        latestComposerDocumentRef.current = {
          ...latestDocument,
          blocks: {
            ...latestDocument.blocks,
            [block.id]: {
              ...latestDocument.blocks[block.id],
              summary: {
                ...latestDocument.blocks[block.id].summary,
                text: nextSummary.trim(),
                hasRecord: true,
                status: 'completed',
                errorTarget: undefined,
                streamingText: undefined,
              },
              syncStatus: 'summary_unsynced',
            } as ComposerBlock,
          },
        }
      }
    },
    [saveParagraphSummaryForBlock]
  )

  const dispatchLatestComposerCommand = useCallback(
    async (command: Parameters<typeof dispatchComposerCommand>[0]) => {
      const result = await dispatchComposerCommand({
        ...command,
        origin: requireCurrentTurnOrigin(),
      })
      if (result.ok && result.document) {
        latestComposerDocumentRef.current = result.document
      }
      return result
    },
    [dispatchComposerCommand, requireCurrentTurnOrigin]
  )

  const runToolCall = useCallback(
    async (
      toolCall: AgentToolCall,
      options: { preview?: boolean } = {}
    ) => {
      if (toolCall.name === 'loadSkill') {
        const name = String(toolCall.input.name ?? '').trim()
        if (!name) {
          throw agentFixableError(
            ERROR_TYPE.INVALID_TOOL_INPUT,
            'loadSkill requires name.'
          )
        }

        try {
          return loadAgentSkill(name)
        } catch (error) {
          throw agentFixableError(
            ERROR_TYPE.INVALID_TOOL_INPUT,
            error instanceof Error ? error.message : `Unknown Agent skill: ${name}`
          )
        }
      }

      if (
        toolCall.name === 'editSummary' &&
        (agentMode === 'reader' || agentMode === 'compile')
      ) {
        throw agentFixableError(
          ERROR_TYPE.MODE_NOT_ALLOWED,
          'Only Writer and Composer modes can edit Composer summaries.'
        )
      }

      if (
        (toolCall.name === 'insertBlock' || toolCall.name === 'deleteBlock') &&
        agentMode !== 'composer'
      ) {
        throw agentFixableError(
          ERROR_TYPE.MODE_NOT_ALLOWED,
          'Only Composer mode can insert or delete Composer blocks.'
        )
      }

      if (toolCall.name === 'createDoc' && agentMode === 'reader') {
        throw agentFixableError(
          ERROR_TYPE.MODE_NOT_ALLOWED,
          'Reader mode cannot create project files.'
        )
      }

      if (toolCall.name === 'deleteDoc' && agentMode !== 'writer') {
        throw agentFixableError(
          ERROR_TYPE.MODE_NOT_ALLOWED,
          'Only Writer mode can delete project files.'
        )
      }

      if (toolCall.name === 'compileLatex' && agentMode !== 'compile') {
        throw agentFixableError(
          ERROR_TYPE.MODE_NOT_ALLOWED,
          'Only Compile mode can compile LaTeX.'
        )
      }

      if (toolCall.name === 'readSource') {
        const latestComposerDocument = latestComposerDocumentRef.current
        return await readSourceTool(toolCall, {
          blocksById: latestComposerDocument.blocks,
          sourceDocuments: latestComposerDocument.sourceDocuments,
          openDocs,
          projectSnapshot,
        })
      }

      if (toolCall.name === 'searchSource') {
        const latestComposerDocument = latestComposerDocumentRef.current
        const query = String(toolCall.input.query ?? '')
        if (!query.trim()) {
          throw agentFixableError(
            ERROR_TYPE.INVALID_TOOL_INPUT,
            'searchSource requires query.'
          )
        }
        return await searchSourceTool(
          query,
          {
            maxResults:
              typeof toolCall.input.maxResults === 'number'
                ? toolCall.input.maxResults
                : undefined,
          },
          {
            blocksById: latestComposerDocument.blocks,
            sourceDocuments: latestComposerDocument.sourceDocuments,
            openDocs,
            projectSnapshot,
          }
        )
      }

      if (toolCall.name === 'editSummary') {
        const latestComposerDocument = latestComposerDocumentRef.current
        const origin = requireCurrentTurnOrigin()
        const result = await editSummaryTool(
          toolCall,
          {
            blocksById: latestComposerDocument.blocks,
            saveParagraphSummary,
            saveParagraphSummaryForBlock: saveAgentParagraphSummary,
            createOperationId: () => createId('op'),
            origin,
          },
          options.preview ? 'preview' : 'apply'
        )
        const operation = result.operation
        if (!options.preview) {
          auditLogRef.current = [...auditLogRef.current, operation]
          recordAppliedOperationForSyncSettlement(operation)
        }
        return { ...result, operation }
      }

      if (toolCall.name === 'createDoc') {
        const latestFileTreeData = fileTreeDataRef.current
        if (!latestFileTreeData) {
          throw fatalAgentError(
            ERROR_TYPE.AGENT_STATE_CONFLICT,
            'File tree is not ready.'
          )
        }
        const result = await createDocTool(toolCall, {
          projectId,
          fileTreeData: latestFileTreeData,
          createOperationId: () => createId('op'),
          getOrigin: requireCurrentTurnOrigin,
        })
        const operation = addCurrentTurnOrigin(result.operation)
        let nextFileTreeData = latestFileTreeData
        for (const createdFolder of result.createdFolders) {
          dispatchCreateFolder(
            createdFolder.parentFolderId,
            createdFolder.folder
          )
          nextFileTreeData = createEntityInTree(
            nextFileTreeData,
            createdFolder.parentFolderId,
            {
              ...createdFolder.folder,
              type: 'folder',
            }
          )
        }
        dispatchCreateDoc(result.parentFolderId, result.doc)
        fileTreeDataRef.current = createEntityInTree(
          nextFileTreeData,
          result.parentFolderId,
          {
            ...result.doc,
            type: 'doc',
          }
        )
        await refreshLatestComposerDocument()
        auditLogRef.current = [...auditLogRef.current, operation]
        return { ...result, operation }
      }

      if (toolCall.name === 'deleteDoc') {
        const latestFileTreeData = fileTreeDataRef.current
        if (!latestFileTreeData) {
          throw fatalAgentError(
            ERROR_TYPE.AGENT_STATE_CONFLICT,
            'File tree is not ready.'
          )
        }
        const result = await deleteDocTool(toolCall, {
          projectId,
          fileTreeData: latestFileTreeData,
          createOperationId: () => createId('op'),
          getOrigin: requireCurrentTurnOrigin,
        })
        const operation = addCurrentTurnOrigin(result.operation)
        dispatchDelete(result.docId)
        fileTreeDataRef.current = deleteInTree(
          latestFileTreeData,
          result.docId
        )
        await refreshLatestComposerDocument()
        auditLogRef.current = [...auditLogRef.current, operation]
        return { ...result, operation }
      }

      if (toolCall.name === 'compileLatex') {
        const stopOnFirstError =
          typeof toolCall.input.stopOnFirstError === 'boolean'
            ? toolCall.input.stopOnFirstError
            : undefined
        const result = await compileContext.runCompileForAgent(
          stopOnFirstError === undefined ? {} : { stopOnFirstError }
        )
        const entries = [
          ...result.logEntries.errors
            .slice(0, COMPILE_LOG_ERROR_ENTRY_LIMIT)
            .map(summarizeCompileEntry),
          ...result.logEntries.warnings
            .slice(0, COMPILE_LOG_WARNING_ENTRY_LIMIT)
            .map(summarizeCompileEntry),
        ]

        return {
          status: result.data?.status ?? result.status ?? 'error',
          pdfGenerated: Boolean(
            result.data?.status === 'success' &&
              result.data.outputFiles?.some(file => file.path === 'output.pdf')
          ),
          errorCount: result.logEntries.errors.length,
          warningCount: result.logEntries.warnings.length,
          typesettingCount: result.logEntries.typesetting.length,
          entries,
          stoppedOnFirstError:
            (result.data?.status ?? result.status) === 'stopped-on-first-error',
        }
      }

      if (toolCall.name === 'insertBlock') {
        const latestComposerDocument = latestComposerDocumentRef.current
        const result = await insertBlockTool(toolCall, {
          blocksById: latestComposerDocument.blocks,
          sourceDocuments: latestComposerDocument.sourceDocuments,
          resolveDocByPath,
          dispatchComposerCommand: dispatchLatestComposerCommand,
          createOperationId: () => createId('op'),
        })
        const operation = addCurrentTurnOrigin(result.operation)
        auditLogRef.current = [...auditLogRef.current, operation]
        return { ...result, operation }
      }

      if (toolCall.name === 'deleteBlock') {
        const latestComposerDocument = latestComposerDocumentRef.current
        const result = await deleteBlockTool(toolCall, {
          blocksById: latestComposerDocument.blocks,
          sourceDocuments: latestComposerDocument.sourceDocuments,
          resolveDocByPath,
          dispatchComposerCommand: dispatchLatestComposerCommand,
          createOperationId: () => createId('op'),
        })
        const operation = addCurrentTurnOrigin(result.operation)
        const deletedDoc = result.operation.resources.find(
          (
            resource
          ): resource is Extract<
            AgentOperation['resources'][number],
            { kind: 'doc' }
          > => resource.kind === 'doc'
        )
        const deletedDocId = deletedDoc?.id
        if (deletedDocId && fileTreeDataRef.current) {
          dispatchDelete(deletedDocId)
          fileTreeDataRef.current = deleteInTree(
            fileTreeDataRef.current,
            deletedDocId
          )
        }
        auditLogRef.current = [...auditLogRef.current, operation]
        return { ...result, operation }
      }

      throw agentFixableError(
        ERROR_TYPE.INVALID_TOOL_INPUT,
        `Unsupported tool: ${toolCall.name}`
      )
    },
    [
      addCurrentTurnOrigin,
      agentMode,
      dispatchLatestComposerCommand,
      dispatchCreateDoc,
      dispatchCreateFolder,
      dispatchDelete,
      compileContext,
      refreshLatestComposerDocument,
      openDocs,
      projectId,
      projectSnapshot,
      recordAppliedOperationForSyncSettlement,
      resolveDocByPath,
      saveAgentParagraphSummary,
      saveParagraphSummary,
    ]
  )

  const applyPatchCall = useCallback(
    async (
      call: AgentApplyPatchCall,
      options: { preview?: boolean } = {}
    ): Promise<AgentOperation> => {
      if (agentMode !== 'writer' && agentMode !== 'compile') {
        throw agentFixableError(
          ERROR_TYPE.MODE_NOT_ALLOWED,
          'Only Writer and Compile modes can edit LaTeX source.'
        )
      }

      const operation = await applyPatchCallTool(
        call,
        {
          resolveDocByPath,
          ensureSourceDocumentAccess,
          createOperationId: () => createId('op'),
        },
        requireCurrentTurnOrigin(),
        options.preview ? 'preview' : 'apply'
      )
      const operationWithOrigin = addCurrentTurnOrigin(operation)
      if (!options.preview) {
        const normalizedParagraphs = await normalizeWriterInsertedParagraphs(operationWithOrigin, {
          projectId,
          ensureSourceDocumentAccess,
          refreshCurrentDocument: async (docId, offset) => {
            if (currentDocument?.doc_id !== docId) {
              return
            }
            await openDocWithId(docId, {
              gotoOffset: offset,
              forceReopen: true,
            })
          },
          refreshComposerDocument: refreshLatestComposerDocument,
        })
        if (normalizedParagraphs.length > 0) {
          operationWithOrigin.normalizedParagraphs = normalizedParagraphs
        }
        auditLogRef.current = [...auditLogRef.current, operationWithOrigin]
        recordAppliedOperationForSyncSettlement(operationWithOrigin)
      }
      return operationWithOrigin
    },
    [
      agentMode,
      addCurrentTurnOrigin,
      ensureSourceDocumentAccess,
      currentDocument,
      requireCurrentTurnOrigin,
      openDocWithId,
      projectId,
      refreshLatestComposerDocument,
      recordAppliedOperationForSyncSettlement,
      resolveDocByPath,
    ]
  )

  const applyReviewedOperation = useCallback(
    async (operation: AgentOperation) => {
      if (
        (operation.type !== 'patch-doc' &&
          operation.type !== 'update-summary') ||
        !operation.rollback
      ) {
        throw fatalAgentError(
          ERROR_TYPE.REVIEW_CONFLICT,
          `Unsupported reviewed operation: ${operation.type}`
        )
      }
      if (!operation.origin) {
        throw fatalAgentError(
          ERROR_TYPE.REVIEW_CONFLICT,
          'Reviewed Agent operation is missing its turn origin.'
        )
      }

      if (operation.type === 'update-summary') {
        const block = latestComposerDocumentRef.current.blocks[operation.blockId]
        const rollback = operation.rollback
        if (!block || rollback.type !== 'update-summary') {
          throw fatalAgentError(
            ERROR_TYPE.REVIEW_CONFLICT,
            'Reviewed Agent summary operation is no longer valid.'
          )
        }
        if (block.summary.text !== rollback.beforeSummary) {
          throw fatalAgentError(
            ERROR_TYPE.REVIEW_CONFLICT,
            'Summary could not be applied because the summary changed.'
          )
        }

        await saveAgentParagraphSummary(block, operation.summary, {
          origin: operation.origin,
        })
        auditLogRef.current = [...auditLogRef.current, operation]
        recordAppliedOperationForSyncSettlement({
          ...operation,
          status: 'applied',
        })
        return
      }

      const rollback = operation.rollback
      if (rollback.type !== 'patch-doc') {
        throw fatalAgentError(
          ERROR_TYPE.REVIEW_CONFLICT,
          'Reviewed Agent patch operation is no longer valid.'
        )
      }
      const access = await ensureSourceDocumentAccess(
        operation.docId,
        operation.path
      )
      const index = access.text.indexOf(rollback.beforeText)
      if (index === -1) {
        throw fatalAgentError(
          ERROR_TYPE.REVIEW_CONFLICT,
          'Patch could not be applied because the document changed.'
        )
      }

      const nextText =
        access.text.slice(0, index) +
        rollback.afterText +
        access.text.slice(index + rollback.beforeText.length)

      setAutomaticSummaryOrigin(operation.origin)
      try {
        await access.applyFullText(nextText, { origin: operation.origin })
        const normalizedParagraphs = await normalizeWriterInsertedParagraphs(operation, {
          projectId,
          ensureSourceDocumentAccess,
          refreshCurrentDocument: async (docId, offset) => {
            if (currentDocument?.doc_id !== docId) {
              return
            }
            await openDocWithId(docId, {
              gotoOffset: offset,
              forceReopen: true,
            })
          },
          refreshComposerDocument: refreshLatestComposerDocument,
        })
        if (normalizedParagraphs.length > 0) {
          operation.normalizedParagraphs = normalizedParagraphs
        }
      } finally {
        setAutomaticSummaryOrigin(null)
      }
      auditLogRef.current = [...auditLogRef.current, operation]
      recordAppliedOperationForSyncSettlement({
        ...operation,
        status: 'applied',
      })
    },
    [
      currentDocument,
      ensureSourceDocumentAccess,
      openDocWithId,
      projectId,
      recordAppliedOperationForSyncSettlement,
      refreshLatestComposerDocument,
      saveAgentParagraphSummary,
      setAutomaticSummaryOrigin,
    ]
  )

  const rollbackOperation = useCallback(
    async (
      operation: AgentOperation,
      rollback: AgentRollbackOperation,
      rollbackRunId?: string
    ) => {
      const rollbackOrigin = createRollbackOrigin(operation, rollbackRunId)
      setAutomaticSummaryOrigin(rollbackOrigin)
      try {
        await rollbackOperationTool(
          rollback,
          {
            blocksById,
            saveParagraphSummary,
            ensureSourceDocumentAccess,
          },
          rollbackOrigin
        )
      } finally {
        setAutomaticSummaryOrigin(null)
      }
    },
    [
      blocksById,
      createRollbackOrigin,
      ensureSourceDocumentAccess,
      saveParagraphSummary,
      setAutomaticSummaryOrigin,
    ]
  )

  return {
    auditLog: auditLogRef.current,
    applyPatchCall,
    applyReviewedOperation,
    beginAgentTurn,
    beginSyncSettlement,
    endAgentTurn,
    finalizeSyncSettlement,
    parseUnifiedPatch,
    rollbackOperation,
    runToolCall,
  }
}
