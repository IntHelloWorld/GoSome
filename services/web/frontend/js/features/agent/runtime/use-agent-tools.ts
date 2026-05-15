import { useCallback, useRef } from 'react'
import { useProjectContext } from '@/shared/context/project-context'
import { useEditorManagerContext } from '@/features/ide-react/context/editor-manager-context'
import { useEditorOpenDocContext } from '@/features/ide-react/context/editor-open-doc-context'
import { useFileTreeData } from '@/shared/context/file-tree-data-context'
import { useProjectBlocks } from '@/features/composer/context/project-blocks-context'
import { findEntityByPath } from '@/features/file-tree/util/path'
import type {
  AgentApplyPatchCall,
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

export function useAgentTools() {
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
      blocksById,
      composerDocument.sourceDocuments,
      ensureSourceDocumentAccess,
      openDocs,
      projectSnapshot,
      saveParagraphSummary,
    ]
  )

  const applyPatchCall = useCallback(
    async (call: AgentApplyPatchCall): Promise<AgentOperation> => {
      const operation = await applyPatchCallTool(call, {
        resolveDocByPath,
        ensureSourceDocumentAccess,
        createOperationId: () => createId('op'),
      })
      auditLogRef.current = [...auditLogRef.current, operation]
      return operation
    },
    [ensureSourceDocumentAccess, resolveDocByPath]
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
    parseUnifiedPatch,
    rollbackOperation,
    runToolCall,
  }
}
