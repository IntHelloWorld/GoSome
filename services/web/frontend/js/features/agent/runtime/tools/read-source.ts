import type { AgentToolCall } from '../../types/agent'
import type { ReadSourceContext } from './types'
import {
  getLineNumberAtOffset,
  numberSourceLines,
} from './source-utils'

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

    const path = sourceDocuments[docId]?.path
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
