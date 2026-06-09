import { useCallback, useEffect, useRef } from 'react'
import { useProjectContext } from '@/shared/context/project-context'
import { useEditorManagerContext } from '@/features/ide-react/context/editor-manager-context'
import { useEditorOpenDocContext } from '@/features/ide-react/context/editor-open-doc-context'
import { useFileTreeData } from '@/shared/context/file-tree-data-context'
import { useProjectBlocks } from '@/features/composer/context/project-blocks-context'
import { useComposerCommandsContext } from '@/features/composer/context/composer-commands-context'
import type { Folder } from '@ol-types/folder'
import {
  COMPOSER_BLOCK_TYPE,
  getComposerIdentityId,
} from '@/features/composer/types/composer'
import { findEntityByPath } from '@/features/file-tree/util/path'
import type {
  AgentApplyPatchCall,
  AgentMode,
  AgentOperation,
  AgentRollbackOperation,
  AgentToolCall,
} from '../types/agent'
import { parseUnifiedPatch } from './apply-patch'
import { applyPatchCallTool } from './tools/apply-patch-call'
import { createDocTool } from './tools/create-doc'
import { deleteBlockTool } from './tools/delete-block'
import { editSummaryTool } from './tools/edit-summary'
import { insertBlockTool } from './tools/insert-block'
import { readSourceTool } from './tools/read-source'
import { rollbackOperationTool } from './tools/rollback'
import { searchSourceTool } from './tools/search-source'
import { ensureSourceDocumentAccess as ensureSourceDocumentAccessTool } from './tools/source-document-access'
import { createId, normalizePath } from './tools/source-utils'

export function useAgentTools(agentMode: AgentMode) {
  const { projectId, projectSnapshot } = useProjectContext()
  const { openDocs } = useEditorManagerContext()
  const { currentDocument } = useEditorOpenDocContext()
  const { fileTreeData } = useFileTreeData()
  const {
    blocksById,
    document: composerDocument,
    saveParagraphSummary,
    setParagraphSyncStatus,
  } = useProjectBlocks()
  const { dispatchComposerCommand } = useComposerCommandsContext()
  const auditLogRef = useRef<AgentOperation[]>([])
  const createdDocsByPathRef = useRef(new Map<string, string>())
  const createdFoldersByPathRef = useRef(new Map<string, Folder>())
  const sourceEditedParagraphIdsRef = useRef(new Set<string>())
  const summaryEditedParagraphIdsRef = useRef(new Set<string>())

  useEffect(() => {
    createdDocsByPathRef.current.clear()
    createdFoldersByPathRef.current.clear()
  }, [projectId])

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

  const finalizeSyncSettlement = useCallback(async () => {
    const syncedParagraphIds = [...sourceEditedParagraphIdsRef.current].filter(
      paragraphId => summaryEditedParagraphIdsRef.current.has(paragraphId)
    )

    sourceEditedParagraphIdsRef.current.clear()
    summaryEditedParagraphIdsRef.current.clear()

    await Promise.all(
      syncedParagraphIds.map(paragraphId =>
        setParagraphSyncStatus(paragraphId, 'synced')
      )
    )
  }, [setParagraphSyncStatus])

  const resolveDocByPath = useCallback(
    (path: string) => {
      const normalized = normalizePath(path)
      const createdDocId = createdDocsByPathRef.current.get(normalized)
      if (createdDocId) {
        return { docId: createdDocId, path: normalized }
      }

      if (!fileTreeData) {
        return null
      }

      const match = findEntityByPath(fileTreeData, normalized)
      return match?.type === 'doc'
        ? { docId: match.entity._id, path: normalized }
        : null
    },
    [fileTreeData]
  )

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

  const runToolCall = useCallback(
    async (toolCall: AgentToolCall) => {
      if (toolCall.name === 'editSummary' && agentMode === 'reader') {
        throw new Error('Reader mode cannot edit Composer summaries.')
      }

      if (
        (toolCall.name === 'insertBlock' || toolCall.name === 'deleteBlock') &&
        agentMode !== 'composer'
      ) {
        throw new Error('Only Composer mode can insert or delete Composer blocks.')
      }

      if (toolCall.name === 'createDoc' && agentMode === 'reader') {
        throw new Error('Reader mode cannot create project files.')
      }

      if (toolCall.name === 'readSource') {
        return await readSourceTool(toolCall, {
          blocksById,
          sourceDocuments: composerDocument.sourceDocuments,
          openDocs,
          projectSnapshot,
        })
      }

      if (toolCall.name === 'searchSource') {
        const query = String(toolCall.input.query ?? '')
        if (!query.trim()) {
          throw new Error('searchSource requires query.')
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
            blocksById,
            sourceDocuments: composerDocument.sourceDocuments,
            openDocs,
            projectSnapshot,
          }
        )
      }

      if (toolCall.name === 'editSummary') {
        const result = await editSummaryTool(toolCall, {
          blocksById,
          saveParagraphSummary,
          createOperationId: () => createId('op'),
        })
        auditLogRef.current = [...auditLogRef.current, result.operation]
        recordAppliedOperationForSyncSettlement(result.operation)
        return result
      }

      if (toolCall.name === 'createDoc') {
        if (!fileTreeData) {
          throw new Error('File tree is not ready.')
        }
        const result = await createDocTool(toolCall, {
          projectId,
          fileTreeData,
          createOperationId: () => createId('op'),
          getCreatedDocId: path =>
            createdDocsByPathRef.current.get(normalizePath(path)),
          registerCreatedDoc: (path, docId) => {
            createdDocsByPathRef.current.set(normalizePath(path), docId)
          },
          getCreatedFolder: path =>
            createdFoldersByPathRef.current.get(normalizePath(path)),
          registerCreatedFolder: (path, folder) => {
            createdFoldersByPathRef.current.set(normalizePath(path), folder)
          },
        })
        auditLogRef.current = [...auditLogRef.current, result.operation]
        return result
      }

      if (toolCall.name === 'insertBlock') {
        const result = await insertBlockTool(toolCall, {
          blocksById,
          dispatchComposerCommand,
          createOperationId: () => createId('op'),
        })
        auditLogRef.current = [...auditLogRef.current, result.operation]
        return result
      }

      if (toolCall.name === 'deleteBlock') {
        const result = await deleteBlockTool(toolCall, {
          blocksById,
          dispatchComposerCommand,
          createOperationId: () => createId('op'),
        })
        auditLogRef.current = [...auditLogRef.current, result.operation]
        return result
      }

      throw new Error(`Unsupported tool: ${toolCall.name}`)
    },
    [
      agentMode,
      blocksById,
      composerDocument.sourceDocuments,
      fileTreeData,
      openDocs,
      projectId,
      projectSnapshot,
      recordAppliedOperationForSyncSettlement,
      dispatchComposerCommand,
      saveParagraphSummary,
    ]
  )

  const applyPatchCall = useCallback(
    async (
      call: AgentApplyPatchCall,
      options: { preview?: boolean } = {}
    ): Promise<AgentOperation> => {
      if (agentMode !== 'writer') {
        throw new Error('Only Writer mode can edit LaTeX source.')
      }

      const operation = await applyPatchCallTool(
        call,
        {
          resolveDocByPath,
          ensureSourceDocumentAccess,
          createOperationId: () => createId('op'),
        },
        options.preview ? 'preview' : 'apply'
      )
      if (!options.preview) {
        auditLogRef.current = [...auditLogRef.current, operation]
        recordAppliedOperationForSyncSettlement(operation)
      }
      return operation
    },
    [
      agentMode,
      ensureSourceDocumentAccess,
      recordAppliedOperationForSyncSettlement,
      resolveDocByPath,
    ]
  )

  const applyReviewedOperation = useCallback(
    async (operation: AgentOperation) => {
      if (operation.type !== 'patch-doc' || !operation.rollback) {
        throw new Error(`Unsupported reviewed operation: ${operation.type}`)
      }

      const access = await ensureSourceDocumentAccess(
        operation.docId,
        operation.path
      )
      const index = access.text.indexOf(operation.rollback.beforeText)
      if (index === -1) {
        throw new Error('Patch could not be applied because the document changed.')
      }

      const nextText =
        access.text.slice(0, index) +
        operation.rollback.afterText +
        access.text.slice(index + operation.rollback.beforeText.length)

      await access.applyFullText(nextText)
      auditLogRef.current = [...auditLogRef.current, operation]
      recordAppliedOperationForSyncSettlement({
        ...operation,
        status: 'applied',
      })
    },
    [ensureSourceDocumentAccess, recordAppliedOperationForSyncSettlement]
  )

  const rollbackOperation = useCallback(
    async (rollback: AgentRollbackOperation) => {
      await rollbackOperationTool(rollback, {
        blocksById,
        saveParagraphSummary,
        ensureSourceDocumentAccess,
      })
    },
    [blocksById, ensureSourceDocumentAccess, saveParagraphSummary]
  )

  return {
    auditLog: auditLogRef.current,
    applyPatchCall,
    applyReviewedOperation,
    beginSyncSettlement,
    finalizeSyncSettlement,
    parseUnifiedPatch,
    rollbackOperation,
    runToolCall,
  }
}
