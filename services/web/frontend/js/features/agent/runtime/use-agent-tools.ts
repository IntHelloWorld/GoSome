import { useCallback, useRef } from 'react'
import { Text } from '@codemirror/state'
import { RegExpCursor, SearchQuery } from '@codemirror/search'
import { useProjectContext } from '@/shared/context/project-context'
import { useEditorManagerContext } from '@/features/ide-react/context/editor-manager-context'
import { useEditorOpenDocContext } from '@/features/ide-react/context/editor-open-doc-context'
import { useFileTreeData } from '@/shared/context/file-tree-data-context'
import { useProjectBlocks } from '@/features/composer/context/project-blocks-context'
import {
  getComposerIdentityId,
  type ComposerBlock,
  type ComposerDocument,
} from '@/features/composer/types/composer'
import { findEntityByPath } from '@/features/file-tree/util/path'
import type { DocumentContainer } from '@/features/ide-react/editor/document-container'
import type { AnyOperation } from '../../../../../types/change'
import type {
  AgentApplyPatchCall,
  AgentOperation,
  AgentRollbackOperation,
  AgentToolCall,
} from '../types/agent'
import { applyUnifiedPatchToText, parseUnifiedPatch } from './apply-patch'
import { createRegExp } from '@/features/source-editor/utils/regexp'
import { signalWithTimeout } from '@/utils/abort-signal'

interface SourceDocumentAccess {
  docId: string
  text: string
  path?: string
  applyFullText: (nextText: string) => void
}

interface BlockSourceRange {
  block: ComposerBlock
  docId: string
  path: string
  from: number
  to: number
}

interface AgentSearchLineResult {
  path: string
  blockId: string
  lineNumber: number
  context: string
}

function createId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

function normalizePath(path: string) {
  return path.replace(/^\/+/, '')
}

function normalizeProjectPath(path: string) {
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

function getBlockSourceRanges(
  block: ComposerBlock,
  sourceDocuments: ComposerDocument['sourceDocuments']
) {
  const ranges: Array<{
    docId: string
    path: string
    from: number
    to: number
  }> = []

  if (
    block.docId &&
    typeof block.from === 'number' &&
    typeof block.to === 'number'
  ) {
    const path = sourceDocuments[block.docId]?.path
    if (path) {
      ranges.push({
        docId: block.docId,
        path: normalizeProjectPath(path),
        from: block.from,
        to: block.to,
      })
    }
  }

  for (const link of block.sourceLinks) {
    if (typeof link.from !== 'number' || typeof link.to !== 'number') {
      continue
    }

    const path = sourceDocuments[link.docId]?.path
    if (!path) {
      continue
    }

    ranges.push({
      docId: link.docId,
      path: normalizeProjectPath(path),
      from: link.from,
      to: link.to,
    })
  }

  return ranges
}

function buildBlockSourceIndex(
  blocksById: Record<string, ComposerBlock>,
  sourceDocuments: ComposerDocument['sourceDocuments']
) {
  const index = new Map<string, BlockSourceRange[]>()

  for (const block of Object.values(blocksById)) {
    for (const range of getBlockSourceRanges(block, sourceDocuments)) {
      const ranges = index.get(range.path) ?? []
      ranges.push({ block, ...range })
      index.set(range.path, ranges)
    }
  }

  for (const ranges of index.values()) {
    ranges.sort((left, right) => {
      if (left.from !== right.from) {
        return left.from - right.from
      }
      return right.to - left.to
    })
  }

  return index
}

function findInnermostBlockRange(
  ranges: BlockSourceRange[],
  from: number,
  to: number
) {
  let match: BlockSourceRange | undefined
  let nearestPreceding: BlockSourceRange | undefined

  for (const range of ranges) {
    if (range.from <= from && range.to >= to) {
      if (!match || range.to - range.from < match.to - match.from) {
        match = range
      }
    }

    if (range.from <= from) {
      if (
        !nearestPreceding ||
        range.from > nearestPreceding.from ||
        (range.from === nearestPreceding.from &&
          range.to - range.from < nearestPreceding.to - nearestPreceding.from)
      ) {
        nearestPreceding = range
      }
    }
  }

  return match ?? nearestPreceding
}

function formatSearchHeader(
  query: string,
  caseSensitive: boolean,
  totalMatches: number,
  truncated: boolean
) {
  const flags = caseSensitive ? '' : 'i'
  const countText = truncated
    ? `showing ${totalMatches} matches`
    : `${totalMatches} matches`

  return `Search /${query}/${flags}: ${countText}`
}

function formatSearchResults(
  query: string,
  caseSensitive: boolean,
  totalMatches: number,
  truncated: boolean,
  lines: AgentSearchLineResult[]
) {
  const output = [
    formatSearchHeader(query, caseSensitive, totalMatches, truncated),
    'Path | Block | Line | Text',
  ]

  for (const line of lines) {
    output.push(
      `${line.path} | ${line.blockId} | L${line.lineNumber} | ${line.context}`
    )
  }

  return output.join('\n')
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
    async (
      query: string,
      options?: { caseSensitive?: boolean; maxResults?: number }
    ) => {
      const searchQuery = new SearchQuery({
        search: query,
        caseSensitive: options?.caseSensitive === true,
        regexp: true,
        literal: false,
      })

      createRegExp(searchQuery)
      await openDocs.awaitBufferedOps(
        signalWithTimeout(new AbortController().signal, 5000)
      )
      await projectSnapshot.refresh()

      const blockSourceIndex = buildBlockSourceIndex(
        blocksById,
        composerDocument.sourceDocuments
      )
      const lineResults: AgentSearchLineResult[] = []
      const seenLines = new Set<string>()
      const maxResults = options?.maxResults
      let matchCount = 0

      for (const path of projectSnapshot.getDocPaths()) {
        const normalizedPath = normalizeProjectPath(path)
        const blockRanges = blockSourceIndex.get(normalizedPath)
        if (!blockRanges?.length) {
          continue
        }

        const content = projectSnapshot.getDocContents(path)
        if (!content) {
          continue
        }

        const text = Text.of(content.split('\n'))
        const cursor = new RegExpCursor(text, searchQuery.search, {
          ignoreCase: !searchQuery.caseSensitive,
        })

        while (!cursor.next().done) {
          if (maxResults !== undefined && matchCount >= maxResults) {
            break
          }

          const { from, to } = cursor.value
          const blockRange = findInnermostBlockRange(blockRanges, from, to)
          if (!blockRange) {
            continue
          }

          const line = text.lineAt(from)
          const lineKey = `${normalizedPath}:${blockRange.block.id}:${line.number}`
          if (!seenLines.has(lineKey)) {
            seenLines.add(lineKey)
            lineResults.push({
              path: normalizedPath,
              blockId: blockRange.block.id,
              lineNumber: line.number,
              context: line.text,
            })
          }
          matchCount += 1
        }

        if (maxResults !== undefined && matchCount >= maxResults) {
          break
        }
      }

      return formatSearchResults(
        query,
        searchQuery.caseSensitive,
        matchCount,
        maxResults !== undefined && matchCount >= maxResults,
        lineResults
      )
    },
    [blocksById, composerDocument.sourceDocuments, openDocs, projectSnapshot]
  )

  const runToolCall = useCallback(
    async (toolCall: AgentToolCall) => {
      if (toolCall.name === 'readSource') {
        const numbered = toolCall.input.numbered === true
        const blockIds = Array.isArray(toolCall.input.blockIds)
          ? toolCall.input.blockIds.filter(
              (id): id is string => typeof id === 'string'
            )
          : []
        if (blockIds.length === 0) {
          return {
            error: 'readSource requires blockIds.',
          }
        }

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

      if (toolCall.name === 'searchSource') {
        const query = String(toolCall.input.query ?? '')
        if (!query.trim()) {
          throw new Error('searchSource requires query.')
        }
        return await searchSource(query, {
          caseSensitive:
            typeof toolCall.input.caseSensitive === 'boolean'
              ? toolCall.input.caseSensitive
              : undefined,
          maxResults:
            typeof toolCall.input.maxResults === 'number'
              ? toolCall.input.maxResults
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
