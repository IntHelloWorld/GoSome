import { useCallback, useRef } from 'react'
import { useEditorManagerContext } from '@/features/ide-react/context/editor-manager-context'
import { useEditorOpenDocContext } from '@/features/ide-react/context/editor-open-doc-context'
import { useFileTreeData } from '@/shared/context/file-tree-data-context'
import { useProjectBlocks } from '@/features/composer/context/project-blocks-context'
import {
  getComposerIdentityId,
  type ComposerBlock,
} from '@/features/composer/types/composer'
import { findEntityByPath, pathInFolder } from '@/features/file-tree/util/path'
import type { Folder } from '../../../../../types/folder'
import type { DocumentContainer } from '@/features/ide-react/editor/document-container'
import type { AnyOperation } from '../../../../../types/change'
import type {
  AgentApplyPatchCall,
  AgentOperation,
  AgentRollbackOperation,
  AgentToolCall,
} from '../types/agent'
import { applyUnifiedPatchToText, parseUnifiedPatch } from './apply-patch'

const MAX_SEARCH_RESULTS = 20
const MAX_SEARCH_CHARS = 12000

interface SourceDocumentAccess {
  docId: string
  text: string
  path?: string
  applyFullText: (nextText: string) => void
}

function createId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

function normalizePath(path: string) {
  return path.replace(/^\/+/, '')
}

function buildReplaceOp(oldText: string, nextText: string): AnyOperation[] {
  if (oldText === nextText) {
    return []
  }

  let prefixLength = 0
  const maxPrefixLength = Math.min(oldText.length, nextText.length)
  while (
    prefixLength < maxPrefixLength &&
    oldText[prefixLength] === nextText[prefixLength]
  ) {
    prefixLength += 1
  }

  let suffixLength = 0
  const maxSuffixLength = Math.min(
    oldText.length - prefixLength,
    nextText.length - prefixLength
  )
  while (
    suffixLength < maxSuffixLength &&
    oldText[oldText.length - suffixLength - 1] ===
      nextText[nextText.length - suffixLength - 1]
  ) {
    suffixLength += 1
  }

  const deletedText = oldText.slice(prefixLength, oldText.length - suffixLength)
  const insertedText = nextText.slice(prefixLength, nextText.length - suffixLength)
  const ops: AnyOperation[] = []

  if (deletedText) {
    ops.push({ p: prefixLength, d: deletedText })
  }
  if (insertedText) {
    ops.push({ p: prefixLength, i: insertedText })
  }

  return ops
}

function joinDocument(document: DocumentContainer) {
  return new Promise<void>((resolve, reject) => {
    document.join(error => {
      if (error) {
        reject(error)
        return
      }
      resolve()
    })
  })
}

function dispatchFullTextReplacement(document: DocumentContainer, nextText: string) {
  const snapshot = document.getSnapshot()
  if (snapshot === undefined) {
    throw new Error('The source document snapshot is not available.')
  }

  const ops = buildReplaceOp(snapshot, nextText)
  if (!ops.length) {
    return
  }

  document.submitOp(...ops)
  document.flush()
}

function getLineNumberAtOffset(text: string, offset: number) {
  return text.slice(0, offset).split('\n').length
}

function numberSourceLines(source: string, startLineNumber = 1) {
  return source
    .split('\n')
    .map((line, index) => `${startLineNumber + index}: ${line}`)
    .join('\n')
}

function createDiffLines(
  diff: string,
  sourceText: string,
  from: number
): AgentOperation['diffLines'] {
  let oldLineNumber = getLineNumberAtOffset(sourceText, from)
  let newLineNumber = oldLineNumber
  return diff
    .replace(/\r\n/g, '\n')
    .split('\n')
    .filter(
      line =>
        line &&
        !line.startsWith('@@') &&
        !line.startsWith('---') &&
        !line.startsWith('+++')
    )
    .map(line => {
      if (line.startsWith('+')) {
        const lineNumber = newLineNumber
        newLineNumber += 1
        return {
          kind: 'added' as const,
          content: line.slice(1),
          lineNumber,
        }
      }
      if (line.startsWith('-')) {
        const lineNumber = oldLineNumber
        oldLineNumber += 1
        return {
          kind: 'removed' as const,
          content: line.slice(1),
          lineNumber,
        }
      }
      const lineNumber = newLineNumber
      oldLineNumber += 1
      newLineNumber += 1
      return {
        kind: 'context' as const,
        content: line.startsWith(' ') ? line.slice(1) : line,
        lineNumber,
      }
    })
}

function collectDocFiles(folder: Folder, root: Folder) {
  const docs: Array<{ docId: string; path: string }> = []

  const visit = (current: Folder) => {
    current.docs.forEach(doc => {
      const path = pathInFolder(root, doc._id)
      if (path) {
        docs.push({ docId: doc._id, path })
      }
    })
    current.folders.forEach(visit)
  }

  visit(folder)
  return docs
}

export function useAgentTools() {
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
    async (docId: string, path?: string): Promise<SourceDocumentAccess> => {
      if (currentDocument?.doc_id === docId && currentDocument.cm6?.view) {
        const view = currentDocument.cm6.view
        return {
          docId,
          path,
          text: view.state.doc.toString(),
          applyFullText(nextText) {
            view.dispatch({
              changes: {
                from: 0,
                to: view.state.doc.length,
                insert: nextText,
              },
            })
          },
        }
      }

      const document = openDocs.getDocument(docId)
      if (!document) {
        throw new Error('Unable to open the source document in the background.')
      }

      await joinDocument(document)
      const snapshot = document.getSnapshot()
      if (snapshot === undefined) {
        throw new Error('The source document snapshot is not available.')
      }

      return {
        docId,
        path,
        text: snapshot,
        applyFullText(nextText) {
          dispatchFullTextReplacement(document, nextText)
        },
      }
    },
    [currentDocument, openDocs]
  )

  const searchSource = useCallback(
    async (query: string, options?: { maxResults?: number; maxChars?: number }) => {
      if (!fileTreeData) {
        throw new Error('Project file tree is not ready.')
      }

      const maxResults = Math.min(options?.maxResults ?? MAX_SEARCH_RESULTS, 50)
      const maxChars = Math.min(options?.maxChars ?? MAX_SEARCH_CHARS, 30000)
      const results = []
      let usedChars = 0

      for (const doc of collectDocFiles(fileTreeData, fileTreeData)) {
        const access = await ensureSourceDocumentAccess(doc.docId, doc.path)
        const haystack = access.text
        let offset = 0
        while (results.length < maxResults && usedChars < maxChars) {
          const index = haystack.toLowerCase().indexOf(query.toLowerCase(), offset)
          if (index === -1) {
            break
          }

          const lineStart = haystack.lastIndexOf('\n', index - 1) + 1
          const nextLineBreak = haystack.indexOf('\n', index + query.length)
          const lineEnd = nextLineBreak === -1 ? haystack.length : nextLineBreak
          const context = haystack.slice(lineStart, lineEnd)
          usedChars += context.length
          results.push({
            docId: doc.docId,
            path: doc.path,
            from: index,
            to: index + query.length,
            context,
          })
          offset = index + Math.max(query.length, 1)
        }

        if (results.length >= maxResults || usedChars >= maxChars) {
          break
        }
      }

      return {
        query,
        results,
        truncated: results.length >= maxResults || usedChars >= maxChars,
      }
    },
    [ensureSourceDocumentAccess, fileTreeData]
  )

  const runToolCall = useCallback(
    async (toolCall: AgentToolCall) => {
      if (toolCall.name === 'readSource') {
        const numbered = toolCall.input.numbered === true
        const inputBlockIds = Array.isArray(toolCall.input.blockIds)
          ? toolCall.input.blockIds
          : Array.isArray(toolCall.input.ids)
            ? toolCall.input.ids
            : toolCall.input.blockId
              ? [toolCall.input.blockId]
              : []
        const blockIds = inputBlockIds.filter(
          (id): id is string => typeof id === 'string'
        )
        if (blockIds.length > 0) {
          const results = []
          for (const blockId of blockIds) {
            const block = blocksById[blockId]
            if (!block) {
              results.push({ blockId, error: 'Block not found.' })
              continue
            }

            const sourceLink = block.sourceLinks[0]
            const docId = block.docId ?? sourceLink?.docId
            const from = block.from ?? sourceLink?.from
            const to = block.to ?? sourceLink?.to
            if (!docId || from === undefined || to === undefined) {
              results.push({ blockId, error: 'Block has no source range.' })
              continue
            }

            const path = composerDocument.sourceDocuments[docId]?.path
            const access = await ensureSourceDocumentAccess(docId, path)
            const source = access.text.slice(from, to)
            results.push({
              blockId,
              type: block.type,
              identity: block.identity,
              docId,
              path,
              from,
              to,
              source,
              ...(numbered
                ? {
                    numberedSource: numberSourceLines(
                      source,
                      getLineNumberAtOffset(access.text, from)
                    ),
                  }
                : {}),
            })
          }
          return { blocks: results }
        }

        const path = String(toolCall.input.path ?? '')
        const docId =
          typeof toolCall.input.docId === 'string' ? toolCall.input.docId : ''
        const from =
          typeof toolCall.input.from === 'number' ? toolCall.input.from : undefined
        const to =
          typeof toolCall.input.to === 'number' ? toolCall.input.to : undefined
        const resolved = path ? resolveDocByPath(path) : null
        const targetDocId = resolved?.docId ?? docId
        if (!targetDocId) {
          return {
            error:
              'readSource requires blockIds, or docId/path plus optional from/to.',
          }
        }

        const access = await ensureSourceDocumentAccess(
          targetDocId,
          resolved?.path ?? path
        )
        const source =
          from !== undefined && to !== undefined
            ? access.text.slice(from, to)
            : access.text
        return {
          docId: targetDocId,
          path: access.path,
          from,
          to,
          source,
          ...(numbered
            ? {
                numberedSource: numberSourceLines(
                  source,
                  from === undefined
                    ? 1
                    : getLineNumberAtOffset(access.text, from)
                ),
              }
            : {}),
        }
      }

      if (toolCall.name === 'searchSource') {
        const query = String(toolCall.input.query ?? '')
        if (!query.trim()) {
          throw new Error('searchSource requires query.')
        }
        return await searchSource(query, {
          maxResults:
            typeof toolCall.input.maxResults === 'number'
              ? toolCall.input.maxResults
              : undefined,
          maxChars:
            typeof toolCall.input.maxChars === 'number'
              ? toolCall.input.maxChars
              : undefined,
        })
      }

      if (toolCall.name === 'editSummary') {
        const blockId =
          typeof toolCall.input.blockId === 'string' ? toolCall.input.blockId : ''
        const summary =
          typeof toolCall.input.summary === 'string'
            ? toolCall.input.summary
            : undefined
        if (!blockId || summary === undefined) {
          throw new Error('editSummary requires blockId and summary.')
        }

        const block: ComposerBlock | undefined = blocksById[blockId]
        if (!block || block.type !== 'paragraph') {
          throw new Error('editSummary can only update paragraph blocks.')
        }

        const paragraphId = getComposerIdentityId(block, 'paragraph')
        if (!paragraphId) {
          throw new Error('editSummary could not resolve the paragraph identity.')
        }

        const beforeSummary = block.summary.text
        await saveParagraphSummary(blockId, summary)
        const operation: AgentOperation = {
          id: toolCall.id || createId('op'),
          type: 'update-summary',
          blockId,
          summary,
          resources: [
            { kind: 'composer-block', blockId, access: 'write' },
            { kind: 'summary', paragraphId, access: 'write' },
          ],
          reviewDecision: 'pending',
          status: 'applied',
          diffTarget: {
            type: 'summary',
            absolutePath: `/summary/${blockId}`,
          },
          diffLines: [
            { kind: 'removed', content: beforeSummary },
            { kind: 'added', content: summary },
          ],
          rollback: {
            type: 'update-summary',
            blockId,
            beforeSummary,
            afterSummary: summary,
          },
        }
        auditLogRef.current = [...auditLogRef.current, operation]
        return {
          status: 'applied',
          operation,
        }
      }

      if (toolCall.name === 'compile') {
        return {
          status: 'not_implemented',
          message: 'Compile tool interface is reserved; compile service is not connected yet.',
        }
      }

      throw new Error(`Unsupported tool: ${toolCall.name}`)
    },
    [
      blocksById,
      composerDocument.sourceDocuments,
      ensureSourceDocumentAccess,
      resolveDocByPath,
      saveParagraphSummary,
      searchSource,
    ]
  )

  const applyPatchCall = useCallback(
    async (call: AgentApplyPatchCall): Promise<AgentOperation> => {
      const resolved = resolveDocByPath(call.operation.path)
      if (!resolved) {
        throw new Error(`No source document found for ${call.operation.path}.`)
      }

      const access = await ensureSourceDocumentAccess(resolved.docId, resolved.path)
      const applied = applyUnifiedPatchToText(access.text, call.operation.diff)
      access.applyFullText(applied.nextText)

      const operation: AgentOperation = {
        id: call.id || createId('op'),
        type: 'patch-doc',
        docId: resolved.docId,
        path: call.operation.path,
        from: applied.from,
        to: applied.to,
        insert: applied.insert,
        resources: [{ kind: 'doc', id: resolved.docId, access: 'write' }],
        reviewDecision: 'pending',
        status: 'applied',
        diffTarget: {
          type: 'latex',
          absolutePath: `/${normalizePath(call.operation.path)}`,
        },
        diffLines: createDiffLines(call.operation.diff, access.text, applied.from),
        rollback: {
          type: 'patch-doc',
          docId: resolved.docId,
          path: call.operation.path,
          beforeText: applied.beforeText,
          afterText: applied.afterText,
        },
      }
      auditLogRef.current = [...auditLogRef.current, operation]
      return operation
    },
    [ensureSourceDocumentAccess, resolveDocByPath]
  )

  const rollbackOperation = useCallback(
    async (rollback: AgentRollbackOperation) => {
      if (rollback.type === 'update-summary') {
        const block = blocksById[rollback.blockId]
        if (!block || block.summary.text !== rollback.afterSummary) {
          throw new Error(
            'Rollback failed because the summary changed after the agent edit.'
          )
        }
        await saveParagraphSummary(rollback.blockId, rollback.beforeSummary)
        return
      }

      const access = await ensureSourceDocumentAccess(
        rollback.docId,
        rollback.path
      )
      const index = access.text.indexOf(rollback.afterText)
      if (index === -1) {
        throw new Error('Rollback failed because the source changed after the patch.')
      }
      const nextText =
        access.text.slice(0, index) +
        rollback.beforeText +
        access.text.slice(index + rollback.afterText.length)
      access.applyFullText(nextText)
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
