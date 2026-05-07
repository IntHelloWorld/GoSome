import RailPanelHeader from '@/features/ide-redesign/components/rail/rail-panel-header'
import OLButton from '@/shared/components/ol/ol-button'
import OLIconButton from '@/shared/components/ol/ol-icon-button'
import OLTooltip from '@/shared/components/ol/ol-tooltip'
import MaterialIcon from '@/shared/components/material-icon'
import { useAgentChat } from '../hooks/use-agent-chat'
import { AgentInput } from './agent-input'
import { AgentMessage } from './agent-message'

interface AgentHistorySession {
  id: string
  title: string
  meta: string
}

const historySessions: AgentHistorySession[] = []

function AgentHistoryEmptyState() {
  if (historySessions.length > 0) {
    return (
      <div className="agent-history-list">
        {historySessions.map(session => (
          <button
            className="agent-history-list__item"
            key={session.id}
            type="button"
          >
            <span className="agent-history-list__title">{session.title}</span>
            <span className="agent-history-list__meta">{session.meta}</span>
          </button>
        ))}
      </div>
    )
  }

  return (
    <div className="agent-panel__empty-icon" aria-hidden="true">
      <MaterialIcon type="smart_toy" unfilled />
    </div>
  )
}

export default function AgentPanel() {
  const {
    messages,
    status,
    pendingOperations,
    sendMessage,
    applyPendingOperations,
    cancelRun,
    reviewOperation,
  } = useAgentChat()

  const busy = status === 'running' || status === 'applying'
  const canApply =
    status === 'waiting_confirmation' &&
    pendingOperations.some(operation => operation.reviewDecision === 'approved')

  return (
    <div className="agent-panel">
      <RailPanelHeader
        title="Agent"
        actions={[
          <OLTooltip
            id="agent-history-sessions"
            description="History sessions"
            overlayProps={{ placement: 'bottom' }}
            key="history-sessions"
          >
            <OLIconButton
              className="rail-panel-header-button-subdued"
              icon="history"
              accessibilityLabel="History sessions"
              size="sm"
              type="button"
            />
          </OLTooltip>,
          <OLTooltip
            id="agent-new-session"
            description="New session"
            overlayProps={{ placement: 'bottom' }}
            key="new-session"
          >
            <OLIconButton
              className="rail-panel-header-button-subdued"
              icon="add"
              accessibilityLabel="New session"
              size="sm"
              type="button"
            />
          </OLTooltip>,
        ]}
      />
      <div className="agent-panel__body">
        {messages.length === 0 ? (
          <AgentHistoryEmptyState />
        ) : (
          <div className="agent-thread">
            {messages.map(message => (
              <AgentMessage
                message={message}
                key={message.id}
                onReviewOperation={reviewOperation}
              />
            ))}
          </div>
        )}
      </div>

      {canApply && (
        <div className="agent-panel__review-actions">
          <OLButton
            variant="primary"
            size="sm"
            leadingIcon="check"
            onClick={applyPendingOperations}
            isLoading={status === 'applying'}
          >
            Apply
          </OLButton>
          <OLButton
            variant="secondary"
            size="sm"
            leadingIcon="close"
            onClick={cancelRun}
          >
            Cancel
          </OLButton>
        </div>
      )}

      <AgentInput disabled={busy} onSubmit={sendMessage} />
    </div>
  )
}
