import type { AgentToolCall } from '../../types/agent'
import type { ReadSourceContext } from './types'
import { signalWithTimeout } from '@/utils/abort-signal'
import {
  getLineNumberAtOffset,
  normalizeProjectPath,
  numberSourceLines,
} from './source-utils'
import {
  isComposerSectionBlock,
  type ComposerBlock,
} from '@/features/composer/types/composer'

function resolveReadSourceRange(
  block: ComposerBlock,
  sourceLink: ComposerBlock['sourceLinks'][number] | undefined,
  textLength: number
) {
  if (block.type === 'file') {
    return {
      from: 0,
      to: textLength,
    }
  }

  const from = block.from ?? sourceLink?.from
  const to = block.to ?? sourceLink?.to
  if (typeof from !== 'number' || typeof to !== 'number') {
    return null
  }

  return { from, to }
}

function resolveBlockReadSourceRanges(
  block: ComposerBlock,
  sourceLink: ComposerBlock['sourceLinks'][number] | undefined,
  blocksById: Record<string, ComposerBlock>,
  docId: string,
  textLength: number
) {
  if (!isComposerSectionBlock(block)) {
    const range = resolveReadSourceRange(block, sourceLink, textLength)
    return range ? [range] : []
  }

  const from = block.from ?? sourceLink?.from
  if (typeof from !== 'number') {
    return []
  }

  const nextBoundaryFrom = Object.values(blocksById).reduce<number | null>(
    (nextFrom, candidate) => {
      if (
        candidate.id === block.id ||
        candidate.docId !== docId ||
        !isComposerSectionBlock(candidate) ||
        typeof candidate.from !== 'number' ||
        candidate.from <= from ||
        typeof candidate.sectionLevel !== 'number' ||
        typeof block.sectionLevel !== 'number' ||
        candidate.sectionLevel > block.sectionLevel
      ) {
        return nextFrom
      }

      return nextFrom === null || candidate.from < nextFrom
        ? candidate.from
        : nextFrom
    },
    null
  )

  return [
    {
      from,
      to: nextBoundaryFrom ?? textLength,
    },
  ]
}

export async function readSourceTool(
  toolCall: AgentToolCall,
  context: ReadSourceContext
) {
  const { blocksById, sourceDocuments, openDocs, projectSnapshot } = context
  const numbered = toolCall.input.numbered === true
  const path = typeof toolCall.input.path === 'string' ? toolCall.input.path : ''
  const blockIds = Array.isArray(toolCall.input.blockIds)
    ? toolCall.input.blockIds.filter(
        (id): id is string => typeof id === 'string'
      )
    : []

  if (path) {
    const normalizedPath = normalizeProjectPath(path)
    if (!normalizedPath.endsWith('.tex')) {
      return {
        error: 'readSource path must be a .tex file.',
      }
    }

    await openDocs.awaitBufferedOps(
      signalWithTimeout(new AbortController().signal, 5000)
    )
    await projectSnapshot.refresh()

    const source = projectSnapshot.getDocContents(normalizedPath)
    if (source === null) {
      return {
        error: 'Source document not found.',
        path: normalizedPath,
      }
    }

    return {
      documents: [
        {
          path: normalizedPath,
          source,
          ...(numbered
            ? {
                numberedSource: numberSourceLines(source, 1),
              }
            : {}),
        },
      ],
    }
  }

  if (blockIds.length === 0) {
    return {
      error: 'readSource requires path or blockIds.',
    }
  }

  await openDocs.awaitBufferedOps(
    signalWithTimeout(new AbortController().signal, 5000)
  )
  await projectSnapshot.refresh()

  const results = []
  for (const blockId of blockIds) {
    const block = blocksById[blockId]
    if (!block) {
      results.push({ blockId, error: 'Block not found.' })
      continue
    }

    const sourceLink = block.sourceLinks[0]
    const docId = block.docId ?? sourceLink?.docId
    if (!docId) {
      results.push({ blockId, error: 'Block has no source document.' })
      continue
    }

    const path = sourceDocuments[docId]?.path
    if (!path) {
      results.push({ blockId, error: 'Block has no source path.' })
      continue
    }

    const normalizedPath = normalizeProjectPath(path)
    const text = projectSnapshot.getDocContents(normalizedPath)
    if (text === null) {
      results.push({ blockId, error: 'Source document not found.' })
      continue
    }

    const ranges = resolveBlockReadSourceRanges(
      block,
      sourceLink,
      blocksById,
      docId,
      text.length
    )
    if (ranges.length === 0) {
      results.push({ blockId, error: 'Block has no source range.' })
      continue
    }

    const firstRange = ranges[0]!
    const lastRange = ranges[ranges.length - 1]!
    const sourceFrom = firstRange.from
    const sourceTo = lastRange.to
    const source = ranges
      .map(range => text.slice(range.from, range.to))
      .join('\n')
    results.push({
      blockId,
      type: block.type,
      identity: block.identity,
      docId,
      path: normalizedPath,
      from: sourceFrom,
      to: sourceTo,
      ranges,
      source,
      ...(numbered
        ? {
            numberedSource: ranges
              .map(range =>
                numberSourceLines(
                  text.slice(range.from, range.to),
                  getLineNumberAtOffset(text, range.from)
                )
              )
              .join('\n'),
          }
        : {}),
    })
  }

  return { blocks: results }
}
