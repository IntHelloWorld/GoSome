import {
  Bot,
  ChevronLeft,
  GitFork,
  Plus,
  Sparkles,
  Trash2,
  Undo2,
} from 'lucide-react'
import { Badge } from '@/shared/components/ui/badge'
import { Button } from '@/shared/components/ui/button'
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/shared/components/ui/card'
import { Textarea } from '@/shared/components/ui/textarea'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/shared/components/ui/tooltip'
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
import { AgentAttachmentPreviewDialog } from './agent-attachment-preview'
import type {
  AgentChatMessage,
  AgentRunStatus,
  AgentSession,
  AgentVisualAttachment,
} from '../types/agent'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { DEFAULT_AGENT_SESSION_TITLE } from '../settings/agent-settings'

function formatSessionMeta(session: AgentSession, t: TFunction) {
  const updatedAt = new Date(session.updatedAt)
  const timestamp = Number.isNaN(updatedAt.getTime())
    ? ''
    : updatedAt.toLocaleString()
  return [timestamp, t('agent_message_count', { count: session.messageCount })]
    .filter(Boolean)
    .join(' · ')
}

function getSessionStatusLabel(
  status: AgentRunStatus | undefined,
  t: TFunction
) {
  switch (status) {
    case 'running':
    case 'cancelling':
    case 'applying':
      return t('agent_session_running')
    case 'waiting_confirmation':
      return t('agent_review_required')
    case 'waiting_patch_conflict':
      return t('agent_context_changed')
    case 'error':
      return t('agent_operation_failed')
    case 'cancelled':
      return t('agent_change_cancelled')
    default:
      return null
  }
}

function getSessionDisplayTitle(title: string, t: TFunction) {
  return title === DEFAULT_AGENT_SESSION_TITLE ? t('agent_new_session') : title
}

function AgentEmptyThread() {
  const { t } = useTranslation()

  return (
    <Card className="agent-panel__empty" size="sm">
      <CardHeader>
        <div className="agent-panel__empty-icon" aria-hidden="true">
          <Sparkles />
        </div>
        <CardTitle>{t('agent_empty_title')}</CardTitle>
        <CardDescription>{t('agent_empty_description')}</CardDescription>
      </CardHeader>
    </Card>
  )
}

function AgentSessionList({
  sessions,
  statusBySession,
  activeRunSessionId,
  lockedSessionIds,
  onSelectSession,
  onDeleteSession,
}: {
  sessions: AgentSession[]
  statusBySession: Record<string, AgentRunStatus>
  activeRunSessionId: string | null
  lockedSessionIds: Set<string>
  onSelectSession: (sessionId: string) => void
  onDeleteSession: (sessionId: string) => void
}) {
  const { t } = useTranslation()

  if (sessions.length === 0) {
    return <AgentEmptyThread />
  }

  return (
    <div className="agent-history-list" role="list">
      {sessions.map(session => {
        const locked = lockedSessionIds.has(session.id)
        const running = activeRunSessionId === session.id
        const statusLabel = getSessionStatusLabel(
          statusBySession[session.id],
          t
        )
        return (
          <Card
            className="agent-history-list__item"
            data-locked={locked || undefined}
            key={session.id}
            size="sm"
            role="listitem"
          >
            <button
              className="agent-history-list__open"
              type="button"
              disabled={locked}
              onClick={() => onSelectSession(session.id)}
            >
              <span className="agent-history-list__title">
                {getSessionDisplayTitle(session.title, t)}
              </span>
              {session.lastMessagePreview && (
                <span className="agent-history-list__preview">
                  {session.lastMessagePreview}
                </span>
              )}
              <span className="agent-history-list__meta">
                {formatSessionMeta(session, t)}
              </span>
              {(locked || statusLabel) && (
                <Badge
                  variant={statusLabel ? 'secondary' : 'outline'}
                  className="agent-history-list__status"
                >
                  {locked ? t('agent_open_in_another_tab') : statusLabel}
                </Badge>
              )}
            </button>
            <Button
              className="agent-history-list__delete"
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label={t('agent_delete_session')}
              disabled={locked || running}
              onClick={() => onDeleteSession(session.id)}
            >
              <Trash2 />
            </Button>
          </Card>
        )
      })}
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
  const { t } = useTranslation()

  return (
    <div className="agent-thread-header">
      <Button
        className="agent-thread-header__back"
        type="button"
        variant="ghost"
        size="icon-xs"
        aria-label={t('agent_back_to_sessions')}
        onClick={onBack}
      >
        <ChevronLeft />
      </Button>
      <div className="agent-thread-header__main">
        <span
          className="agent-thread-header__title"
          title={getSessionDisplayTitle(session.title, t)}
        >
          {getSessionDisplayTitle(session.title, t)}
        </span>
      </div>
    </div>
  )
}

function getMessageCopyContent(message: AgentChatMessage) {
  return message.content?.trim() ?? ''
}

function getAssistantTurnCopyContent(messages: AgentChatMessage[]) {
  return messages.map(getMessageCopyContent).filter(Boolean).join('\n\n')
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
  const { t } = useTranslation()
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
      <Textarea
        ref={textareaRef}
        className="agent-message-edit__textarea"
        value={value}
        onChange={event => setValue(event.currentTarget.value)}
        onKeyDown={handleKeyDown}
        disabled={disabled}
        rows={1}
      />
      <div className="agent-message-edit__actions">
        <Button
          className="agent-message-edit__button agent-message-edit__button--cancel"
          type="button"
          variant="outline"
          size="sm"
          onClick={onCancel}
          disabled={disabled}
        >
          {t('cancel')}
        </Button>
        <Button
          className="agent-message-edit__button agent-message-edit__button--send"
          type="submit"
          size="sm"
          disabled={disabled || !value.trim()}
        >
          {t('send')}
        </Button>
      </div>
    </form>
  )
}

function AgentMessageRun({
  messages,
  onReviewOperation,
  onPatchConflictDecision,
  activePatchConflictMessageId,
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
  onOpenAttachmentPreview,
}: {
  messages: AgentChatMessage[]
  onReviewOperation: (
    operationId: string,
    reviewDecision: 'approved' | 'rejected'
  ) => boolean | Promise<boolean>
  onPatchConflictDecision?: (decision: 'continue' | 'cancel') => void
  activePatchConflictMessageId?: string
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
  onOpenAttachmentPreview: (attachment: AgentVisualAttachment) => void
}) {
  const { t } = useTranslation()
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
                onPatchConflictDecision={
                  message.id === activePatchConflictMessageId
                    ? onPatchConflictDecision
                    : undefined
                }
                copyContent={
                  message.role === 'user' ? getMessageCopyContent(message) : ''
                }
                onEdit={
                  message.id === lastEditableUserMessageId
                    ? () => onStartEdit(message)
                    : undefined
                }
                onOpenAttachmentPreview={onOpenAttachmentPreview}
              />
            )}
          </div>
        ))}
      </>
    )
  }

  const visibleMessages = messages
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
          onPatchConflictDecision={
            message.id === activePatchConflictMessageId
              ? onPatchConflictDecision
              : undefined
          }
          onOpenAttachmentPreview={onOpenAttachmentPreview}
        />
      ))}
      <div className="agent-message-run__copy">
        {copyContent && (
          <AgentCopyButton
            content={copyContent}
            tooltipId={`agent-copy-turn-${messages[messages.length - 1].id}`}
          />
        )}
        <TooltipProvider delayDuration={250}>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                onClick={() => onFork(messages[messages.length - 1].id)}
                variant="ghost"
                size="icon-xs"
                aria-label={t('agent_fork_session')}
                className="agent-copy-button"
              >
                <GitFork />
              </Button>
            </TooltipTrigger>
            <TooltipContent>{t('agent_fork_session')}</TooltipContent>
          </Tooltip>
        </TooltipProvider>
        {canRollback && (
          <TooltipProvider delayDuration={250}>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  onClick={onRollback}
                  variant="ghost"
                  size="icon-xs"
                  aria-label={t('agent_rollback_turn')}
                  className="agent-copy-button"
                >
                  <Undo2 />
                </Button>
              </TooltipTrigger>
              <TooltipContent>{t('agent_rollback_turn')}</TooltipContent>
            </Tooltip>
          </TooltipProvider>
        )}
      </div>
    </div>
  )
}

export default function AgentPanel() {
  const { t } = useTranslation()
  const { showGenericConfirmModal } = useModalsContext()
  const {
    sessions,
    statusBySession,
    activeRunSessionId,
    backgroundRunSessionId,
    lockedSessionIds,
    currentSessionLocked,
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
    cancelRun,
    reviewOperation,
    continuePatchConflict,
    cancelPatchConflict,
    setPermissionMode,
    setAgentMode,
  } = useAgentChat()
  const threadScrollRef = useRef<HTMLDivElement>(null)
  const messageRuns = useMemo(() => buildMessageRuns(messages), [messages])
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null)
  const [editValue, setEditValue] = useState('')
  const [previewAttachment, setPreviewAttachment] =
    useState<AgentVisualAttachment | null>(null)

  const currentSessionBusy =
    status === 'running' ||
    status === 'cancelling' ||
    status === 'applying' ||
    status === 'waiting_confirmation' ||
    status === 'waiting_patch_conflict'
  const busy = currentSessionBusy || backgroundRunSessionId !== null
  const lastEditableUserMessage = useMemo(
    () =>
      [...messages]
        .reverse()
        .find(message => message.role === 'user' && message.kind === 'text'),
    [messages]
  )
  const activePatchConflictMessageId = useMemo(
    () =>
      [...messages]
        .reverse()
        .find(message => message.patchConflict?.status === 'pending')?.id,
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
      <header className="agent-panel__header">
        <div className="agent-panel__identity">
          <span className="agent-panel__avatar" aria-hidden="true">
            <Bot />
          </span>
          <div className="agent-panel__heading">
            <h2>{t('agent')}</h2>
            <span>{t('agent_workspace_assistant')}</span>
          </div>
        </div>
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                aria-label={t('agent_new_session')}
                disabled={activeRunSessionId !== null}
                onClick={() => {
                  void createNewSession()
                }}
              >
                <Plus />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom">
              {t('agent_new_session')}
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
      </header>
      <div className="agent-panel__body">
        {!currentSessionId ? (
          <div className="agent-panel__scroll">
            <AgentSessionList
              sessions={sessions}
              statusBySession={statusBySession}
              activeRunSessionId={activeRunSessionId}
              lockedSessionIds={lockedSessionIds}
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
                      activePatchConflictMessageId={
                        activePatchConflictMessageId
                      }
                      onPatchConflictDecision={decision => {
                        if (decision === 'continue') {
                          void continuePatchConflict()
                        } else {
                          void cancelPatchConflict()
                        }
                      }}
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
                          title: t('agent_fork_session'),
                          message: t('agent_fork_session_warning'),
                          confirmLabel: t('agent_fork'),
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
                          title: t('agent_rollback_turn'),
                          message: t('agent_rollback_turn_warning'),
                          confirmLabel: t('agent_rollback'),
                          onConfirm: () => {
                            void rollbackLatestTurn()
                          },
                        })
                      }}
                      onOpenAttachmentPreview={setPreviewAttachment}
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
          currentSessionLocked ||
          (currentSessionId
            ? !runtimeSession || runtimeSession.isOwner === false
            : false)
        }
        statusHint={
          backgroundRunSessionId
            ? t('agent_running_in_another_session')
            : currentSessionLocked
              ? t('agent_open_in_another_tab')
              : currentSessionId && runtimeSession?.isOwner === false
                ? t('agent_active_in_another_tab')
                : undefined
        }
        isRunning={status === 'running' || status === 'cancelling'}
        isWaitingForReview={status === 'waiting_confirmation'}
        onStop={cancelRun}
        permissionMode={permissionMode}
        agentMode={agentMode}
        contextBudget={runtimeSession?.contextBudget}
        onPermissionModeChange={setPermissionMode}
        onAgentModeChange={setAgentMode}
        onOpenAttachmentPreview={setPreviewAttachment}
        onSubmit={(content, attachments) =>
          sendMessage(content, { attachments })
        }
      />
      {previewAttachment && (
        <AgentAttachmentPreviewDialog
          attachment={previewAttachment}
          onClose={() => setPreviewAttachment(null)}
        />
      )}
    </div>
  )
}
