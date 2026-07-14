import type {
  AgentRollbackOperation,
  AgentRollbackOrigin,
} from '../../types/agent'
import type { RollbackContext } from './types'
import { ERROR_TYPE, fatalAgentError } from '../agent-errors'

export async function rollbackOperationTool(
  rollback: AgentRollbackOperation,
  context: RollbackContext,
  origin: AgentRollbackOrigin
) {
  const { blocksById, saveParagraphSummary, ensureSourceDocumentAccess } = context

  if (rollback.type === 'update-summary') {
    const block = blocksById[rollback.blockId]
    if (!block || block.summary.text !== rollback.afterSummary) {
      throw fatalAgentError(
        ERROR_TYPE.ROLLBACK_CONFLICT,
        'Rollback failed because the summary changed after the agent edit.'
      )
    }
    await saveParagraphSummary(rollback.blockId, rollback.beforeSummary, {
      origin,
      syncStatus: rollback.beforeSyncStatus,
    })
    return { appliedRange: undefined }
  }

  const access = await ensureSourceDocumentAccess(rollback.docId, rollback.path)
  const index = access.text.indexOf(rollback.afterText)
  if (index === -1) {
    throw fatalAgentError(
      ERROR_TYPE.ROLLBACK_CONFLICT,
      'Rollback failed because the source changed after the patch.'
    )
  }
  const nextText =
    access.text.slice(0, index) +
    rollback.beforeText +
    access.text.slice(index + rollback.afterText.length)
  await access.applyFullText(nextText, { origin })
  return {
    appliedRange: {
      docId: rollback.docId,
      from: index,
      to: index + rollback.afterText.length,
    },
  }
}
