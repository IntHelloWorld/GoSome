import type { AgentToolCall } from '../../types/agent'
import type { ReadSourceContext } from './types'
import { getLineNumberAtOffset, numberSourceLines } from './source-utils'

export async function readSourceTool(
  toolCall: AgentToolCall,
  context: ReadSourceContext
) {
  const { blocksById, sourceDocuments, ensureSourceDocumentAccess } = context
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
    console.debug('[agent-debug]', 'readSource opening source document', {
      blockId,
      docId,
      path,
    })
    const access = await ensureSourceDocumentAccess(docId, path)
    console.debug('[agent-debug]', 'readSource source document opened', {
      blockId,
      docId,
      path,
      textLength: access.text.length,
    })
    const from = block.from ?? sourceLink?.from
    const to = block.to ?? sourceLink?.to
    if ((from === undefined || to === undefined) && block.type !== 'file') {
      console.debug('[agent-debug]', 'readSource block has no range', {
        blockId,
        type: block.type,
      })
      results.push({ blockId, error: 'Block has no source range.' })
      continue
    }

    const sourceFrom = from ?? 0
    const sourceTo = to ?? access.text.length
    const source = access.text.slice(sourceFrom, sourceTo)
    results.push({
      blockId,
      type: block.type,
      identity: block.identity,
      docId,
      path,
      from: sourceFrom,
      to: sourceTo,
      source,
      ...(numbered
        ? {
            numberedSource: numberSourceLines(
              source,
              getLineNumberAtOffset(access.text, sourceFrom)
            ),
          }
        : {}),
    })
    console.debug('[agent-debug]', 'readSource block completed', {
      blockId,
      type: block.type,
      path,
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
