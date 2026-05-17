import RailPanelHeader from '@/features/ide-redesign/components/rail/rail-panel-header'
import OLButton from '@/shared/components/ol/ol-button'
import OLIconButton from '@/shared/components/ol/ol-icon-button'
import OLTooltip from '@/shared/components/ol/ol-tooltip'
import MaterialIcon from '@/shared/components/material-icon'
import { useAgentChat } from '../hooks/use-agent-chat'
import { AgentInput } from './agent-input'
import { AgentMessage } from './agent-message'
import type { AgentSession } from '../types/agent'

function formatSessionMeta(session: AgentSession) {
  const updatedAt = new Date(session.updatedAt)
  const timestamp = Number.isNaN(updatedAt.getTime())
    ? ''
    : updatedAt.toLocaleString()
  return [timestamp, `${session.messageCount} messages`]
    .filter(Boolean)
    .join(' · ')
}

function AgentEmptyThread() {
  return (
    <div className="agent-panel__empty-icon" aria-hidden="true">
      <MaterialIcon type="smart_toy" unfilled />
    </div>
  )
}

function AgentSessionList({
  sessions,
  onSelectSession,
  onDeleteSession,
}: {
  sessions: AgentSession[]
  onSelectSession: (sessionId: string) => void
  onDeleteSession: (sessionId: string) => void
}) {
  if (sessions.length === 0) {
    return <AgentEmptyThread />
  }

  return (
    <div className="agent-history-list">
      {sessions.map(session => (
        <div className="agent-history-list__item" key={session.id}>
          <button
            className="agent-history-list__open"
            type="button"
            onClick={() => onSelectSession(session.id)}
          >
            <span className="agent-history-list__title">{session.title}</span>
            {session.lastMessagePreview && (
              <span className="agent-history-list__preview">
                {session.lastMessagePreview}
              </span>
            )}
            <span className="agent-history-list__meta">
              {formatSessionMeta(session)}
            </span>
          </button>
          <button
            className="agent-history-list__delete"
            type="button"
            aria-label="Delete session"
            onClick={() => onDeleteSession(session.id)}
          >
            <MaterialIcon type="delete" />
          </button>
        </div>
      ))}
    </div>
  )
}

function AgentThreadHeader({
  session,
  onBack,
}: {
  session: AgentSession
  onBack: () => void
}) {
  return (
    <div className="agent-thread-header">
      <button
        className="agent-thread-header__back"
        type="button"
        aria-label="Back to sessions"
        onClick={onBack}
      >
        <MaterialIcon type="chevron_left" />
      </button>
      <div className="agent-thread-header__main">
        <span className="agent-thread-header__title" title={session.title}>
          {session.title}
        </span>
      </div>
    </div>
  )
}

export default function AgentPanel() {
  const {
    sessions,
    currentSession,
    currentSessionId,
    messages,
    status,
    pendingOperations,
    createNewSession,
    deleteSession,
    selectSession,
    showSessionList,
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
              onClick={() => {
                void createNewSession()
              }}
            />
          </OLTooltip>,
        ]}
      />
      <div className="agent-panel__body">
        {!currentSessionId ? (
          <AgentSessionList
            sessions={sessions}
            onDeleteSession={deleteSession}
            onSelectSession={sessionId => {
              void selectSession(sessionId)
            }}
          />
        ) : (
          <>
            {currentSession && (
              <AgentThreadHeader
                session={currentSession}
                onBack={showSessionList}
              />
            )}
            {messages.length === 0 ? (
              <AgentEmptyThread />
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
          </>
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
