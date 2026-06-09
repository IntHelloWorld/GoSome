import { createComposerBlockIdPlaceholder } from '@/features/block-structure/utils/composer-block-id-pool'
import {
  COMPOSER_BLOCK_TYPE,
  type ComposerBlockType,
} from '@/features/composer/types/composer'
import type { AgentOperation, AgentToolCall } from '../../types/agent'
import type { ComposerBlockCommandContext } from './types'

const INSERTABLE_BLOCK_TYPES = new Set<ComposerBlockType>([
  COMPOSER_BLOCK_TYPE.PARAGRAPH,
  COMPOSER_BLOCK_TYPE.SECTION,
  COMPOSER_BLOCK_TYPE.SUBSECTION,
  COMPOSER_BLOCK_TYPE.SUBSUBSECTION,
])

export async function insertBlockTool(
  toolCall: AgentToolCall,
  context: ComposerBlockCommandContext
) {
  const { blocksById, dispatchComposerCommand, createOperationId } = context
  const targetBlockId =
    typeof toolCall.input.targetBlockId === 'string'
      ? toolCall.input.targetBlockId
      : ''
  const position =
    toolCall.input.position === 'before' || toolCall.input.position === 'after'
      ? toolCall.input.position
      : null
  const blockType = toolCall.input.blockType
  const content =
    typeof toolCall.input.content === 'string'
      ? toolCall.input.content.trim()
      : ''

  if (!targetBlockId || !position) {
    throw new Error('insertBlock requires targetBlockId and position.')
  }

  if (
    typeof blockType !== 'string' ||
    !INSERTABLE_BLOCK_TYPES.has(blockType as ComposerBlockType)
  ) {
    throw new Error(
      'insertBlock only supports paragraph, section, subsection, and subsubsection blocks.'
    )
  }

  if (!content) {
    throw new Error('insertBlock requires content.')
  }

  if (!blocksById[targetBlockId]) {
    throw new Error('insertBlock target block was not found.')
  }

  const result = await dispatchComposerCommand({
    type: 'insert-block',
    targetBlockId,
    position,
    blockType: blockType as ComposerBlockType,
    sourceId: createComposerBlockIdPlaceholder(),
    content,
  })

  if (!result.ok) {
    throw new Error(result.error)
  }

  const operation: AgentOperation = {
    id: toolCall.id || createOperationId(),
    type: 'insert-composer-block',
    targetBlockId,
    insertedBlockId: result.insertedBlockId,
    position,
    blockType: blockType as ComposerBlockType,
    content,
    resources: [
      { kind: 'composer-block', blockId: targetBlockId, access: 'write' },
      ...(result.insertedBlockId
        ? [
            {
              kind: 'composer-block' as const,
              blockId: result.insertedBlockId,
              access: 'write' as const,
            },
          ]
        : []),
    ],
    reviewDecision: 'approved',
    status: 'applied',
    diffTarget: {
      type: 'composer',
      absolutePath: `/composer/${result.insertedBlockId ?? targetBlockId}`,
    },
    diffLines: [
      {
        kind: 'added',
        content: result.insertedBlockId
          ? `${blockType} ${result.insertedBlockId} ${position} ${targetBlockId}: ${content}`
          : `${blockType} ${position} ${targetBlockId}: ${content}`,
      },
    ],
  }

  return {
    status: 'applied',
    insertedBlockId: result.insertedBlockId,
    targetBlockId,
    position,
    blockType: blockType as ComposerBlockType,
    content,
    operation,
  }
}
