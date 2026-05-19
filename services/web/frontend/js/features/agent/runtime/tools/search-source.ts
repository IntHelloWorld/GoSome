import { Text } from '@codemirror/state'
import { RegExpCursor } from '@codemirror/search'
import { signalWithTimeout } from '@/utils/abort-signal'
import type {
  AgentSearchLineResult,
  BlockSourceRange,
  SearchSourceContext,
} from './types'
import {
  normalizeProjectPath,
} from './source-utils'
import type {
  ComposerBlock,
  ComposerDocument,
} from '@/features/composer/types/composer'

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

  if (block.type === 'file' && block.docId && block.from === undefined) {
    const path = sourceDocuments[block.docId]?.path
    if (path) {
      ranges.push({
        docId: block.docId,
        path: normalizeProjectPath(path),
        from: 0,
        to: Number.MAX_SAFE_INTEGER,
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
  totalMatches: number,
  truncated: boolean
) {
  const countText = truncated
    ? `showing ${totalMatches} matches`
    : `${totalMatches} matches`

  return `Search /${query}/i: ${countText}`
}

function formatSearchResults(
  query: string,
  totalMatches: number,
  truncated: boolean,
  lines: AgentSearchLineResult[]
) {
  const output = [
    formatSearchHeader(query, totalMatches, truncated),
    'Path | Block | Line | Text',
  ]

  for (const line of lines) {
    output.push(
      `${line.path} | ${line.blockId} | L${line.lineNumber} | ${line.context}`
    )
  }

  return output.join('\n')
}

export async function searchSourceTool(
  query: string,
  options: { maxResults?: number } | undefined,
  context: SearchSourceContext
) {
  const { blocksById, sourceDocuments, openDocs, projectSnapshot } = context

  new RegExp(query, 'gimu')
  await openDocs.awaitBufferedOps(
    signalWithTimeout(new AbortController().signal, 5000)
  )
  await projectSnapshot.refresh()

  const blockSourceIndex = buildBlockSourceIndex(blocksById, sourceDocuments)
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
    const cursor = new RegExpCursor(text, query, {
      ignoreCase: true,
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
    matchCount,
    maxResults !== undefined && matchCount >= maxResults,
    lineResults
  )
}
