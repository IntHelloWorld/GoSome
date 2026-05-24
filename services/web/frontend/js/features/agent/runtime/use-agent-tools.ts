import { useCallback, useRef } from 'react'
import { useProjectContext } from '@/shared/context/project-context'
import { useEditorManagerContext } from '@/features/ide-react/context/editor-manager-context'
import { useEditorOpenDocContext } from '@/features/ide-react/context/editor-open-doc-context'
import { useFileTreeData } from '@/shared/context/file-tree-data-context'
import { useProjectBlocks } from '@/features/composer/context/project-blocks-context'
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
import { editSummaryTool } from './tools/edit-summary'
import { readSourceTool } from './tools/read-source'
import { rollbackOperationTool } from './tools/rollback'
import { searchSourceTool } from './tools/search-source'
import { ensureSourceDocumentAccess as ensureSourceDocumentAccessTool } from './tools/source-document-access'
import { createId, normalizePath } from './tools/source-utils'

export function useAgentTools(agentMode: AgentMode) {
  const { projectSnapshot } = useProjectContext()
  const { openDocs } = useEditorManagerContext()
  const { currentDocument } = useEditorOpenDocContext()
  const { fileTreeData } = useFileTreeData()
  const { blocksById, document: composerDocument, saveParagraphSummary } =
    useProjectBlocks()
  const auditLogRef = useRef<AgentOperation[]>([])

  const resolveDocByPath = useCallback(
    (path: string) => {
      if (!fileTreeData) {
        return null
      }

      const normalized = normalizePath(path)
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

      if (toolCall.name === 'readSource') {
        return await readSourceTool(toolCall, {
          blocksById,
          sourceDocuments: composerDocument.sourceDocuments,
          ensureSourceDocumentAccess,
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
        return result
      }

      throw new Error(`Unsupported tool: ${toolCall.name}`)
    },
    [
      agentMode,
      blocksById,
      composerDocument.sourceDocuments,
      ensureSourceDocumentAccess,
      openDocs,
      projectSnapshot,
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
      }
      return operation
    },
    [agentMode, ensureSourceDocumentAccess, resolveDocByPath]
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
    },
    [ensureSourceDocumentAccess]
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
    parseUnifiedPatch,
    rollbackOperation,
    runToolCall,
  }
}
