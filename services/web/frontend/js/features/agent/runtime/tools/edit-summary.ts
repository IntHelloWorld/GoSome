import {
  COMPOSER_BLOCK_TYPE,
  getComposerIdentityId,
} from '@/features/composer/types/composer'
import type { AgentOperation, AgentToolCall } from '../../types/agent'
import type { EditSummaryContext } from './types'
import { agentFixableError, ERROR_TYPE } from '../agent-errors'

export async function editSummaryTool(
  toolCall: AgentToolCall,
  context: EditSummaryContext,
  mode: 'apply' | 'preview' = 'apply'
) {
  const {
    blocksById,
    saveParagraphSummary,
    saveParagraphSummaryForBlock,
    summarySyncStatus,
    createOperationId,
    origin,
  } = context
  const blockId =
    typeof toolCall.input.blockId === 'string' ? toolCall.input.blockId : ''
  const summary =
    typeof toolCall.input.summary === 'string'
      ? toolCall.input.summary
      : undefined

  if (!blockId || summary === undefined) {
    throw agentFixableError(
      ERROR_TYPE.INVALID_TOOL_INPUT,
      'editSummary requires blockId and summary.'
    )
  }

  const block = blocksById[blockId]
  if (!block || block.type !== COMPOSER_BLOCK_TYPE.PARAGRAPH) {
    throw agentFixableError(
      ERROR_TYPE.TARGET_NOT_FOUND,
      'editSummary can only update paragraph blocks.'
    )
  }

  const paragraphId = getComposerIdentityId(block, 'paragraph')
  if (!paragraphId) {
    throw agentFixableError(
      ERROR_TYPE.TARGET_NOT_FOUND,
      'editSummary could not resolve the paragraph identity.'
    )
  }

  const beforeSummary = block.summary.text
  if (mode === 'apply') {
    if (saveParagraphSummaryForBlock) {
      await saveParagraphSummaryForBlock(block, summary, {
        origin,
        syncStatus: summarySyncStatus,
      })
    } else {
      await saveParagraphSummary(blockId, summary, {
        origin,
        syncStatus: summarySyncStatus,
      })
    }
  }
  const operation: AgentOperation = {
    id: toolCall.id || createOperationId(),
    origin,
    type: 'update-summary',
    blockId,
    summary,
    syncStatus: summarySyncStatus,
    resources: [
      { kind: 'composer-block', blockId, access: 'write' },
      { kind: 'summary', paragraphId, access: 'write' },
    ],
    reviewDecision: 'pending',
    status: mode === 'apply' ? 'applied' : 'proposed',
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
      beforeSyncStatus: block.syncStatus,
    },
  }

  return {
    status: mode === 'apply' ? 'applied' : 'proposed',
    operation,
  }
}
