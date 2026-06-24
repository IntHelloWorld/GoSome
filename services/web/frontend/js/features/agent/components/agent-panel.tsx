import RailPanelHeader from '@/features/ide-redesign/components/rail/rail-panel-header'
import OLIconButton from '@/shared/components/ol/ol-icon-button'
import OLTooltip from '@/shared/components/ol/ol-tooltip'
import MaterialIcon from '@/shared/components/material-icon'
import { useModalsContext } from '@/features/ide-react/context/modals-context'
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react'
import { useAgentChat } from '../hooks/use-agent-chat'
import { AgentCopyButton } from './agent-copy-button'
import { AgentInput } from './agent-input'
import { AgentMessage } from './agent-message'
import type { AgentChatMessage, AgentSession } from '../types/agent'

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

function getMessageCopyContent(message: AgentChatMessage) {
  return message.content?.trim() ?? ''
}

function getAssistantTurnCopyContent(messages: AgentChatMessage[]) {
  return messages
    .map(getMessageCopyContent)
    .filter(Boolean)
    .join('\n\n')
}

function buildMessageRuns(messages: AgentChatMessage[]) {
  const runs: AgentChatMessage[][] = []

  for (const message of messages) {
    const previousRun = runs[runs.length - 1]
    const previousMessage = previousRun?.[previousRun.length - 1]

    if (
      previousRun &&
      previousMessage?.role === 'assistant' &&
      message.role === 'assistant'
    ) {
      previousRun.push(message)
      continue
    }

    if (
      previousRun &&
      previousMessage?.role === 'assistant' &&
      message.role === 'system' &&
      message.kind === 'error'
    ) {
      previousRun.push(message)
      continue
    }

    runs.push([message])
  }

  return runs
}

function getAssistantRunFailureReason(messages: AgentChatMessage[]) {
  const hasGenericFailureMessage = messages.some(
    message =>
      message.role === 'assistant' &&
      message.kind === 'status' &&
      message.content?.trim() === 'Agent run failed.'
  )

  if (!hasGenericFailureMessage) {
    return ''
  }

  return (
    messages
      .find(message => message.role === 'system' && message.kind === 'error')
      ?.content?.trim() ?? ''
  )
}

function isAgentRollbackFailureMessage(message: AgentChatMessage) {
  return (
    message.role === 'system' &&
    message.kind === 'error' &&
    message.content?.startsWith('Rollback failed because') === true
  )
}

function AgentEditMessageForm({
  initialValue,
  disabled,
  onCancel,
  onSubmit,
}: {
  initialValue: string
  disabled?: boolean
  onCancel: () => void
  onSubmit: (content: string) => void
}) {
  const [value, setValue] = useState(initialValue)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  const resizeTextarea = () => {
    const textarea = textareaRef.current
    if (!textarea) {
      return
    }

    textarea.style.height = 'auto'
    textarea.style.height = `${textarea.scrollHeight}px`
  }

  useLayoutEffect(() => {
    resizeTextarea()
  }, [value])

  useEffect(() => {
    const textarea = textareaRef.current
    if (!textarea) {
      return
    }

    resizeTextarea()
    textarea.focus()
    textarea.selectionStart = textarea.value.length
    textarea.selectionEnd = textarea.value.length
  }, [])

  const submit = () => {
    const trimmed = value.trim()
    if (!trimmed || disabled) {
      return
    }
    onSubmit(trimmed)
  }

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    submit()
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (
      event.key !== 'Enter' ||
      event.shiftKey ||
      event.nativeEvent.isComposing
    ) {
      return
    }

    event.preventDefault()
    submit()
  }

  return (
    <form className="agent-message-edit" onSubmit={handleSubmit}>
      <textarea
        ref={textareaRef}
        className="agent-message-edit__textarea"
        value={value}
        onChange={event => setValue(event.currentTarget.value)}
        onKeyDown={handleKeyDown}
        disabled={disabled}
        rows={1}
      />
      <div className="agent-message-edit__actions">
        <button
          className="agent-message-edit__button agent-message-edit__button--cancel"
          type="button"
          onClick={onCancel}
          disabled={disabled}
        >
          Cancel
        </button>
        <button
          className="agent-message-edit__button agent-message-edit__button--send"
          type="submit"
          disabled={disabled || !value.trim()}
        >
          Send
        </button>
      </div>
    </form>
  )
}

function AgentMessageRun({
  messages,
  onReviewOperation,
  lastEditableUserMessageId,
  editingMessageId,
  editValue,
  editDisabled,
  onStartEdit,
  onCancelEdit,
  onSubmitEdit,
  onFork,
  canRollback,
  onRollback,
}: {
  messages: AgentChatMessage[]
  onReviewOperation: (
    operationId: string,
    reviewDecision: 'approved' | 'rejected'
  ) => boolean | Promise<boolean>
  lastEditableUserMessageId?: string
  editingMessageId: string | null
  editValue: string
  editDisabled?: boolean
  onStartEdit: (message: AgentChatMessage) => void
  onCancelEdit: () => void
  onSubmitEdit: (content: string) => void
  onFork: (messageId: string) => void
  canRollback?: boolean
  onRollback: () => void
}) {
  const firstMessage = messages[0]

  if (firstMessage?.role !== 'assistant') {
    return (
      <>
        {messages.map(message => (
          <div className="agent-message-with-edit" key={message.id}>
            {editingMessageId === message.id ? (
              <AgentEditMessageForm
                initialValue={editValue}
                disabled={editDisabled}
                onCancel={onCancelEdit}
                onSubmit={onSubmitEdit}
              />
            ) : (
              <AgentMessage
                message={message}
                onReviewOperation={onReviewOperation}
                copyContent={
                  message.role === 'user' ? getMessageCopyContent(message) : ''
                }
                onEdit={
                  message.id === lastEditableUserMessageId
                    ? () => onStartEdit(message)
                    : undefined
                }
              />
            )}
          </div>
        ))}
      </>
    )
  }

  const failureReason = getAssistantRunFailureReason(messages)
  const visibleMessages = messages.filter(
    message =>
      !(message.role === 'system' && message.kind === 'error') ||
      isAgentRollbackFailureMessage(message)
  )
  const copyContent = getAssistantTurnCopyContent(
    visibleMessages.filter(message => message.role === 'assistant')
  )

  return (
    <div className="agent-message-run agent-message-run--assistant">
      {visibleMessages.map(message => (
        <AgentMessage
          message={message}
          key={message.id}
          onReviewOperation={onReviewOperation}
        />
      ))}
      <div className="agent-message-run__copy">
        {copyContent && (
          <AgentCopyButton
            content={copyContent}
            tooltipId={`agent-copy-turn-${messages[messages.length - 1].id}`}
          />
        )}
        <OLTooltip
          id={`agent-fork-turn-${messages[messages.length - 1].id}`}
          description="Fork session"
          overlayProps={{ delay: 250 }}
        >
          <OLIconButton
            onClick={() => onFork(messages[messages.length - 1].id)}
            variant="link"
            size="sm"
            accessibilityLabel="Fork session"
            className="agent-copy-button"
            icon="call_split"
            unfilled
          />
        </OLTooltip>
        {canRollback && (
          <OLTooltip
            id={`agent-rollback-turn-${messages[messages.length - 1].id}`}
            description="Rollback this turn"
            overlayProps={{ delay: 250 }}
          >
            <OLIconButton
              onClick={onRollback}
              variant="link"
              size="sm"
              accessibilityLabel="Rollback this turn"
              className="agent-copy-button"
              icon="turn_left"
              unfilled
            />
          </OLTooltip>
        )}
        {failureReason && (
          <OLTooltip
            id={`agent-run-failure-${messages[messages.length - 1].id}`}
            description={
              <span className="agent-run-failure-tooltip">
                {failureReason}
              </span>
            }
            overlayProps={{ delay: 250, placement: 'top' }}
            tooltipProps={{ className: 'agent-run-failure-tooltip-wrapper' }}
          >
            <OLIconButton
              variant="link"
              size="sm"
              accessibilityLabel="Show failure reason"
              className="agent-message-run-error-button"
              icon="error"
              unfilled
            />
          </OLTooltip>
        )}
      </div>
    </div>
  )
}

export default function AgentPanel() {
  const { showGenericConfirmModal } = useModalsContext()
  const {
    sessions,
    currentSession,
    currentSessionId,
    messages,
    status,
    runtimeSession,
    latestRollbackableTurnId,
    permissionMode,
    agentMode,
    createNewSession,
    forkSessionThroughMessage,
    rollbackLatestTurn,
    deleteSession,
    selectSession,
    showSessionList,
    sendMessage,
    editLastUserMessage,
    retryLastUserMessage,
    cancelRun,
    reviewOperation,
    setPermissionMode,
    setAgentMode,
  } = useAgentChat()
  const threadScrollRef = useRef<HTMLDivElement>(null)
  const messageRuns = useMemo(() => buildMessageRuns(messages), [messages])
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null)
  const [editValue, setEditValue] = useState('')

  const busy =
    status === 'running' ||
    status === 'applying' ||
    status === 'waiting_confirmation'
  const lastEditableUserMessage = useMemo(
    () =>
      [...messages]
        .reverse()
        .find(message => message.role === 'user' && message.kind === 'text'),
    [messages]
  )
  const hasRetryableError = useMemo(
    () => {
      const lastMessage = messages[messages.length - 1]
      return lastMessage?.role === 'system' && lastMessage.kind === 'error'
    },
    [messages]
  )

  useEffect(() => {
    if (
      editingMessageId &&
      !messages.some(message => message.id === editingMessageId)
    ) {
      setEditingMessageId(null)
      setEditValue('')
    }
  }, [editingMessageId, messages])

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
                  {messageRuns.map(messageRun => (
                    <AgentMessageRun
                      messages={messageRun}
                      key={messageRun[0].id}
                      onReviewOperation={reviewOperation}
                      lastEditableUserMessageId={
                        busy ? undefined : lastEditableUserMessage?.id
                      }
                      editingMessageId={editingMessageId}
                      editValue={editValue}
                      editDisabled={busy}
                      onStartEdit={message => {
                        setEditingMessageId(message.id)
                        setEditValue(message.content ?? '')
                      }}
                      onCancelEdit={() => {
                        setEditingMessageId(null)
                        setEditValue('')
                      }}
                      onSubmitEdit={content => {
                        setEditingMessageId(null)
                        setEditValue('')
                        void editLastUserMessage(content)
                      }}
                      onFork={messageId => {
                        showGenericConfirmModal({
                          title: 'Fork session',
                          message:
                            'Context may have changed since this response was generated, which may affect Agent performance.',
                          confirmLabel: 'Fork',
                          onConfirm: () => {
                            void forkSessionThroughMessage(messageId)
                          },
                        })
                      }}
                      canRollback={
                        !busy &&
                        !!latestRollbackableTurnId &&
                        messageRun.some(
                          message =>
                            message.agentTurnId === latestRollbackableTurnId
                        )
                      }
                      onRollback={() => {
                        showGenericConfirmModal({
                          title: 'Rollback this turn',
                          message:
                            'This will roll back all changes from the latest Agent turn and delete that turn from this session.',
                          confirmLabel: 'Rollback',
                          onConfirm: () => {
                            void rollbackLatestTurn()
                          },
                        })
                      }}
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
        canRetry={hasRetryableError}
        onStop={cancelRun}
        onRetry={() => {
          void retryLastUserMessage()
        }}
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
