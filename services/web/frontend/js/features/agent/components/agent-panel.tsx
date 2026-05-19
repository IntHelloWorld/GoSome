import RailPanelHeader from '@/features/ide-redesign/components/rail/rail-panel-header'
import OLIconButton from '@/shared/components/ol/ol-icon-button'
import OLTooltip from '@/shared/components/ol/ol-tooltip'
import MaterialIcon from '@/shared/components/material-icon'
import { useLayoutEffect, useRef } from 'react'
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
    runtimeSession,
    permissionMode,
    agentMode,
    createNewSession,
    deleteSession,
    selectSession,
    showSessionList,
    sendMessage,
    cancelRun,
    reviewOperation,
    setPermissionMode,
    setAgentMode,
  } = useAgentChat()
  const threadScrollRef = useRef<HTMLDivElement>(null)

  const busy =
    status === 'running' ||
    status === 'applying' ||
    status === 'waiting_confirmation'

  useLayoutEffect(() => {
    const scrollElement = threadScrollRef.current
    if (!scrollElement || !currentSessionId) {
      return
    }

    scrollElement.scrollTop = scrollElement.scrollHeight
  }, [currentSessionId, messages])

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
          <div className="agent-panel__scroll">
            <AgentSessionList
              sessions={sessions}
              onDeleteSession={deleteSession}
              onSelectSession={sessionId => {
                void selectSession(sessionId)
              }}
            />
          </div>
        ) : (
          <>
            {currentSession && (
              <AgentThreadHeader
                session={currentSession}
                onBack={showSessionList}
              />
            )}
            <div className="agent-panel__scroll" ref={threadScrollRef}>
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
            </div>
          </>
        )}
      </div>

      <AgentInput
        disabled={
          busy ||
          (currentSessionId
            ? !runtimeSession || runtimeSession.isOwner === false
            : false)
        }
        statusHint={
          currentSessionId && runtimeSession?.isOwner === false
            ? 'Active in another tab'
            : undefined
        }
        isRunning={status === 'running'}
        isWaitingForReview={status === 'waiting_confirmation'}
        onStop={cancelRun}
        permissionMode={permissionMode}
        agentMode={agentMode}
        contextBudget={runtimeSession?.contextBudget}
        onPermissionModeChange={setPermissionMode}
        onAgentModeChange={setAgentMode}
        onSubmit={sendMessage}
      />
    </div>
  )
}
