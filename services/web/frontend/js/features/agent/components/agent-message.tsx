import MaterialIcon from '@/shared/components/material-icon'
import type { AgentChatMessage } from '../types/agent'
import { AgentDiffCard } from './agent-diff-card'
import { AgentMarkdown } from './agent-markdown'

export function AgentMessage({
  message,
  onReviewOperation,
}: {
  message: AgentChatMessage
  onReviewOperation?: (
    operationId: string,
    reviewDecision: 'approved' | 'rejected'
  ) => void
}) {
  return (
    <div className={`agent-message agent-message--${message.role}`}>
      {message.kind === 'text' && (
        <div className="agent-message__content">
          <AgentMarkdown content={message.content ?? ''} />
        </div>
      )}

      {message.kind === 'status' && (
        <div className="agent-message__status">
          <MaterialIcon type="autorenew" unfilled />
          <AgentMarkdown content={message.content ?? ''} />
        </div>
      )}

      {message.kind === 'error' && (
        <div className="agent-message__error">
          <MaterialIcon type="error" unfilled />
          <AgentMarkdown content={message.content ?? ''} />
        </div>
      )}

      {message.kind === 'operations' && (
        <div className="agent-diff-card-list">
          {message.operations?.map(operation => (
            <AgentDiffCard
              operation={operation}
              key={operation.id}
              onReviewDecision={onReviewOperation}
            />
          ))}
        </div>
      )}
    </div>
  )
}
