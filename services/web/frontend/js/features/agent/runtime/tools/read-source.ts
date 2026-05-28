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
      from: block.from ?? sourceLink?.from ?? 0,
      to: block.to ?? sourceLink?.to ?? textLength,
    }
  }

  const from = block.from ?? sourceLink?.from
  const to = block.to ?? sourceLink?.to
  if (typeof from !== 'number' || typeof to !== 'number') {
    return null
  }

  return { from, to }
}

function isDescendantOfBlock(
  candidate: ComposerBlock,
  ancestorId: string,
  blocksById: Record<string, ComposerBlock>
) {
  let parentId = candidate.parentId
  while (parentId) {
    if (parentId === ancestorId) {
      return true
    }

    parentId = blocksById[parentId]?.parentId ?? null
  }

  return false
}

function resolveMarkedReadSourceRanges(
  block: ComposerBlock,
  sourceLink: ComposerBlock['sourceLinks'][number] | undefined,
  blocksById: Record<string, ComposerBlock>,
  docId: string,
  textLength: number
) {
  if (!isComposerSectionBlock(block) && block.type !== 'file') {
    const range = resolveReadSourceRange(block, sourceLink, textLength)
    return range ? [range] : []
  }

  return Object.values(blocksById)
    .filter(candidate => {
      if (candidate.docId !== docId) {
        return false
      }

      if (candidate.id === block.id) {
        return isComposerSectionBlock(block)
      }

      return isDescendantOfBlock(candidate, block.id, blocksById)
    })
    .map(candidate =>
      resolveReadSourceRange(candidate, candidate.sourceLinks[0], textLength)
    )
    .filter((range): range is { from: number; to: number } => range !== null)
    .sort((left, right) => {
      if (left.from !== right.from) {
        return left.from - right.from
      }

      return left.to - right.to
    })
}

export async function readSourceTool(
  toolCall: AgentToolCall,
  context: ReadSourceContext
) {
  const { blocksById, sourceDocuments, openDocs, projectSnapshot } = context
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

  console.debug('[agent-debug]', 'readSource started', {
    callId: toolCall.id,
    blockIds,
    numbered,
  })
  await openDocs.awaitBufferedOps(
    signalWithTimeout(new AbortController().signal, 5000)
  )
  await projectSnapshot.refresh()

  const results = []
  for (const blockId of blockIds) {
    const blockStartedAt = performance.now()
    const block = blocksById[blockId]
    if (!block) {
      console.debug('[agent-debug]', 'readSource block missing', { blockId })
      results.push({ blockId, error: 'Block not found.' })
      continue
    }

    const sourceLink = block.sourceLinks[0]
    const docId = block.docId ?? sourceLink?.docId
    if (!docId) {
      console.debug('[agent-debug]', 'readSource block has no doc', { blockId })
      results.push({ blockId, error: 'Block has no source document.' })
      continue
    }

    const path = sourceDocuments[docId]?.path
    if (!path) {
      console.debug('[agent-debug]', 'readSource block has no source path', {
        blockId,
        docId,
      })
      results.push({ blockId, error: 'Block has no source path.' })
      continue
    }

    const normalizedPath = normalizeProjectPath(path)
    const text = projectSnapshot.getDocContents(normalizedPath)
    if (text === null) {
      console.debug('[agent-debug]', 'readSource source document missing', {
        blockId,
        docId,
        path: normalizedPath,
      })
      results.push({ blockId, error: 'Source document not found.' })
      continue
    }

    console.debug('[agent-debug]', 'readSource source document loaded', {
      blockId,
      docId,
      path: normalizedPath,
      textLength: text.length,
    })
    const ranges = resolveMarkedReadSourceRanges(
      block,
      sourceLink,
      blocksById,
      docId,
      text.length
    )
    if (ranges.length === 0) {
      console.debug('[agent-debug]', 'readSource block has no range', {
        blockId,
        type: block.type,
      })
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
    console.debug('[agent-debug]', 'readSource block completed', {
      blockId,
      type: block.type,
      path: normalizedPath,
      from: sourceFrom,
      to: sourceTo,
      sourceLength: source.length,
      elapsedMs: Math.round(performance.now() - blockStartedAt),
    })
  }

  console.debug('[agent-debug]', 'readSource completed', {
    callId: toolCall.id,
    resultCount: results.length,
  })
  return { blocks: results }
}
