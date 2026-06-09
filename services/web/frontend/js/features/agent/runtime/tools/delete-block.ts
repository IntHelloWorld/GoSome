import { isComposerSectionBlock } from '@/features/composer/types/composer'
import type { AgentOperation, AgentToolCall } from '../../types/agent'
import type { ComposerBlockCommandContext } from './types'

export async function deleteBlockTool(
  toolCall: AgentToolCall,
  context: ComposerBlockCommandContext
) {
  const { blocksById, dispatchComposerCommand, createOperationId } = context
  const blockId =
    typeof toolCall.input.blockId === 'string' ? toolCall.input.blockId : ''
  const mode =
    toolCall.input.mode === 'block' ||
    toolCall.input.mode === 'sectionHeader'
      ? toolCall.input.mode
      : null

  if (!blockId || !mode) {
    throw new Error('deleteBlock requires blockId and mode.')
  }

  const block = blocksById[blockId]
  if (!block) {
    throw new Error('deleteBlock target block was not found.')
  }

  if (mode === 'sectionHeader' && !isComposerSectionBlock(block)) {
    throw new Error(
      'deleteBlock sectionHeader mode only supports section blocks.'
    )
  }

  const result = await dispatchComposerCommand({
    type: mode === 'sectionHeader' ? 'delete-section-header' : 'delete-block',
    blockId,
  })

  if (!result.ok) {
    throw new Error(result.error)
  }

  const operation: AgentOperation = {
    id: toolCall.id || createOperationId(),
    type: 'delete-composer-block',
    blockId,
    mode,
    resources: [{ kind: 'composer-block', blockId, access: 'write' }],
    reviewDecision: 'approved',
    status: 'applied',
    diffTarget: {
      type: 'composer',
      absolutePath: `/composer/${blockId}`,
    },
    diffLines: [
      {
        kind: 'removed',
        content:
          mode === 'sectionHeader'
            ? `Section header only: ${blockId}`
            : `Block: ${blockId}`,
      },
    ],
  }

  return {
    status: 'applied',
    operation,
  }
}
