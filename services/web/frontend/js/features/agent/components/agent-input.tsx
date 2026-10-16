import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react'
import { useTranslation } from 'react-i18next'
import {
  ArrowUp,
  BookOpen,
  Bot,
  BrainCircuit,
  Braces,
  Check,
  ChevronDown,
  Database,
  FileImage,
  FileText,
  Hammer,
  Paperclip,
  PenLine,
  Search,
  ShieldCheck,
  Square,
  Zap,
  type LucideIcon,
} from 'lucide-react'
import { Badge } from '@/shared/components/ui/badge'
import { Button } from '@/shared/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/shared/components/ui/dropdown-menu'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '@/shared/components/ui/input-group'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/shared/components/ui/popover'
import { Textarea } from '@/shared/components/ui/textarea'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/shared/components/ui/tooltip'
import { useFileTreeData } from '@/shared/context/file-tree-data-context'
import { useProjectContext } from '@/shared/context/project-context'
import type {
  AgentContextBudget,
  AgentMode,
  AgentPermissionMode,
  AgentVisualAttachment,
} from '../types/agent'
import {
  type AgentEncodedVisualAttachment,
  MAX_AGENT_VISUAL_ATTACHMENTS,
  collectAgentAttachableProjectFiles,
  encodeAgentVisualAttachments,
} from '../utils/visual-attachments'
import { AgentAttachmentPreview } from './agent-attachment-preview'
import { useAgentSettings } from '../hooks/use-agent-settings'
import { getAgentModelOptions } from '../settings/agent-settings'

const MODE_OPTIONS: Array<{
  labelKey: string
  value: AgentMode
  icon: LucideIcon
}> = [
  { labelKey: 'agent_mode_reader', value: 'reader', icon: BookOpen },
  { labelKey: 'agent_mode_writer', value: 'writer', icon: PenLine },
  { labelKey: 'agent_mode_composer', value: 'composer', icon: Braces },
  { labelKey: 'agent_mode_compile', value: 'compile', icon: Hammer },
]

const ACCESS_OPTIONS: Array<{
  labelKey: string
  shortLabelKey: string
  value: AgentPermissionMode
  icon: LucideIcon
}> = [
  {
    labelKey: 'agent_access_interactive',
    shortLabelKey: 'agent_access_interactive_short',
    value: 'interactive',
    icon: ShieldCheck,
  },
  {
    labelKey: 'agent_access_autonomous',
    shortLabelKey: 'agent_access_autonomous_short',
    value: 'autonomous',
    icon: Zap,
  },
]

function formatTokenCount(value?: number) {
  if (typeof value !== 'number') return '--'
  return value >= 1000 ? `${Math.round(value / 1000)}k` : String(value)
}

function formatPercent(value?: number) {
  return typeof value === 'number' ? `${Math.round(value * 100)}%` : '--'
}

function ContextDetails({
  contextBudget,
}: {
  contextBudget?: AgentContextBudget
}) {
  const { t } = useTranslation()

  if (!contextBudget) {
    return (
      <div className="agent-context-tooltip">
        <strong>{t('agent_context_window')}</strong>
        <span>{t('agent_no_usage_yet')}</span>
      </div>
    )
  }

  return (
    <div className="agent-context-tooltip">
      <strong>{t('agent_context_window')}</strong>
      <span>
        {t('agent_tokens_used', {
          used: formatTokenCount(contextBudget.inputTokens),
          total: formatTokenCount(contextBudget.contextWindowTokens),
        })}
      </span>
      <span>
        {t('agent_tokens_available', {
          count: formatTokenCount(contextBudget.remainingTokens),
        })}
      </span>
    </div>
  )
}

function AgentStatusPanel({
  disabled,
  permissionMode,
  agentMode,
  contextBudget,
  onPermissionModeChange,
  onAgentModeChange,
}: {
  disabled?: boolean
  permissionMode: AgentPermissionMode
  agentMode: AgentMode
  contextBudget?: AgentContextBudget
  onPermissionModeChange: (mode: AgentPermissionMode) => void
  onAgentModeChange: (mode: AgentMode) => void
}) {
  const { t } = useTranslation()
  const { defaultModelId, setSettings } = useAgentSettings()
  const modeOptions = MODE_OPTIONS.map(option => ({
    ...option,
    label: t(option.labelKey),
  }))
  const accessOptions = ACCESS_OPTIONS.map(option => ({
    ...option,
    label: t(option.labelKey),
    shortLabel: t(option.shortLabelKey),
  }))
  const modelOptions = getAgentModelOptions(t)
  const selectedMode =
    modeOptions.find(option => option.value === agentMode) ?? modeOptions[0]
  const selectedAccess =
    accessOptions.find(option => option.value === permissionMode) ??
    accessOptions[0]
  const selectedModel =
    modelOptions.find(option => option.value === defaultModelId) ??
    modelOptions[0]
  const ModeIcon = selectedMode.icon
  const AccessIcon = selectedAccess.icon

  return (
    <TooltipProvider>
      <div className="agent-status-panel" aria-label={t('agent_status')}>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              disabled={disabled}
              className="agent-status-panel__item agent-status-panel__item--primary"
            >
              <ModeIcon />
              <span>{selectedMode.label}</span>
              <ChevronDown />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" side="top">
            <DropdownMenuLabel>{t('agent_switch_mode')}</DropdownMenuLabel>
            <DropdownMenuRadioGroup
              value={agentMode}
              onValueChange={value => onAgentModeChange(value as AgentMode)}
            >
              {modeOptions.map(option => {
                const Icon = option.icon
                return (
                  <DropdownMenuRadioItem
                    value={option.value}
                    key={option.value}
                  >
                    <Icon />
                    {option.label}
                  </DropdownMenuRadioItem>
                )
              })}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              disabled={disabled}
              className="agent-status-panel__item"
            >
              <AccessIcon />
              <span>{selectedAccess.shortLabel}</span>
              <ChevronDown />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" side="top">
            <DropdownMenuLabel>{t('agent_choose_access')}</DropdownMenuLabel>
            <DropdownMenuRadioGroup
              value={permissionMode}
              onValueChange={value =>
                onPermissionModeChange(value as AgentPermissionMode)
              }
            >
              {accessOptions.map(option => {
                const Icon = option.icon
                return (
                  <DropdownMenuRadioItem
                    value={option.value}
                    key={option.value}
                  >
                    <Icon />
                    {option.label}
                  </DropdownMenuRadioItem>
                )
              })}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              disabled={disabled}
              className="agent-status-panel__item agent-status-panel__item--model"
            >
              <BrainCircuit />
              <span>{selectedModel.label}</span>
              <ChevronDown />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" side="top">
            <DropdownMenuLabel>{t('agent_choose_model')}</DropdownMenuLabel>
            <DropdownMenuRadioGroup
              value={defaultModelId}
              onValueChange={value => setSettings({ defaultModelId: value })}
            >
              {modelOptions.map(option => (
                <DropdownMenuRadioItem
                  value={option.value}
                  key={option.value}
                >
                  <Bot />
                  {option.label}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              className="agent-status-panel__item agent-status-panel__item--context"
              aria-label={t('agent_context_window')}
            >
              <Database />
              <span>{formatPercent(contextBudget?.usedRatio)}</span>
            </Button>
          </TooltipTrigger>
          <TooltipContent side="top">
            <ContextDetails contextBudget={contextBudget} />
          </TooltipContent>
        </Tooltip>
      </div>
    </TooltipProvider>
  )
}

export function AgentInput({
  disabled,
  isRunning,
  isWaitingForReview,
  statusHint,
  onStop,
  permissionMode,
  agentMode,
  contextBudget,
  onPermissionModeChange,
  onAgentModeChange,
  onOpenAttachmentPreview,
  onSubmit,
}: {
  disabled?: boolean
  isRunning?: boolean
  isWaitingForReview?: boolean
  statusHint?: string
  onStop?: () => void
  permissionMode: AgentPermissionMode
  agentMode: AgentMode
  contextBudget?: AgentContextBudget
  onPermissionModeChange: (mode: AgentPermissionMode) => void
  onAgentModeChange: (mode: AgentMode) => void
  onOpenAttachmentPreview?: (attachment: AgentVisualAttachment) => void
  onSubmit: (
    value: string,
    attachments: AgentEncodedVisualAttachment[]
  ) => void | Promise<void>
}) {
  const { t } = useTranslation()
  const { projectId } = useProjectContext()
  const { fileTreeData } = useFileTreeData()
  const [value, setValue] = useState('')
  const [runSeconds, setRunSeconds] = useState(0)
  const [attachmentPickerOpen, setAttachmentPickerOpen] = useState(false)
  const [attachmentQuery, setAttachmentQuery] = useState('')
  const [attachmentError, setAttachmentError] = useState('')
  const [attachments, setAttachments] = useState<AgentVisualAttachment[]>([])

  const attachableFiles = useMemo(
    () =>
      fileTreeData ? collectAgentAttachableProjectFiles(fileTreeData) : [],
    [fileTreeData]
  )
  const selectedAttachmentIds = useMemo(
    () => new Set(attachments.map(attachment => attachment.id)),
    [attachments]
  )
  const attachmentLimitReached =
    attachments.length >= MAX_AGENT_VISUAL_ATTACHMENTS
  const filteredAttachableFiles = useMemo(() => {
    const query = attachmentQuery.trim().toLowerCase()
    return (query
      ? attachableFiles.filter(file => file.path.toLowerCase().includes(query))
      : attachableFiles
    ).slice(0, 12)
  }, [attachableFiles, attachmentQuery])

  useEffect(() => {
    if (disabled) {
      setAttachmentPickerOpen(false)
    }
  }, [disabled])

  useEffect(() => {
    if (!isRunning) {
      setRunSeconds(0)
      return
    }

    const startedAt = Date.now()
    const interval = window.setInterval(() => {
      setRunSeconds(Math.floor((Date.now() - startedAt) / 1000))
    }, 1000)
    return () => window.clearInterval(interval)
  }, [isRunning])

  const submitValue = useCallback(() => {
    const trimmed = value.trim()
    if ((!trimmed && attachments.length === 0) || disabled) return

    setAttachmentError('')
    void encodeAgentVisualAttachments(projectId, attachments)
      .then(encodedAttachments => {
        void Promise.resolve(onSubmit(trimmed, encodedAttachments)).catch(
          error => {
            setAttachmentError(
              error instanceof Error
                ? error.message
                : t('agent_attach_visual_failed')
            )
          }
        )
        setValue('')
        setAttachments([])
        setAttachmentPickerOpen(false)
        setAttachmentQuery('')
      })
      .catch(error => {
        setAttachmentError(
          error instanceof Error
            ? error.message
            : t('agent_attach_visual_failed')
        )
      })
  }, [attachments, disabled, onSubmit, projectId, t, value])

  const addAttachment = (attachment: AgentVisualAttachment) => {
    setAttachmentError('')
    setAttachments(current => {
      if (current.some(item => item.id === attachment.id)) return current
      if (current.length >= MAX_AGENT_VISUAL_ATTACHMENTS) {
        setAttachmentError(
          t('agent_attach_visual_limit', {
            count: MAX_AGENT_VISUAL_ATTACHMENTS,
          })
        )
        return current
      }
      return [...current, attachment]
    })
    setAttachmentPickerOpen(false)
    setAttachmentQuery('')
  }

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    if (isWaitingForReview) return
    if (isRunning) {
      onStop?.()
      return
    }
    submitValue()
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
    submitValue()
  }

  const statusMessage = isWaitingForReview
    ? t('agent_review_diff')
    : statusHint

  return (
    <form className="agent-input" onSubmit={handleSubmit}>
      <div className="agent-input__composer">
        <AgentAttachmentPreview
          attachments={attachments}
          onRemove={attachmentId => {
            setAttachmentError('')
            setAttachments(current =>
              current.filter(attachment => attachment.id !== attachmentId)
            )
          }}
          onOpenPreview={onOpenAttachmentPreview}
        />
        <Textarea
          className="agent-input__textarea"
          value={value}
          onChange={event => setValue(event.currentTarget.value)}
          onKeyDown={handleKeyDown}
          placeholder={t('agent_ask_placeholder')}
          rows={3}
          disabled={disabled}
        />

        <div className="agent-input__actions">
          <Popover
            open={attachmentPickerOpen}
            onOpenChange={setAttachmentPickerOpen}
          >
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={t('agent_insert_image_file')}
                disabled={disabled || attachmentLimitReached}
              >
                <Paperclip />
              </Button>
            </PopoverTrigger>
            <PopoverContent
              align="start"
              side="top"
              className="agent-attachment-picker"
            >
              <InputGroup className="agent-attachment-picker__search">
                <InputGroupAddon>
                  <Search aria-hidden="true" />
                </InputGroupAddon>
                <InputGroupInput
                  type="search"
                  aria-label={t('agent_search_project_images')}
                  value={attachmentQuery}
                  onChange={event =>
                    setAttachmentQuery(event.currentTarget.value)
                  }
                  onKeyDown={event => {
                    if (event.key === 'Enter') event.preventDefault()
                  }}
                  placeholder={t('agent_search_project_images')}
                  autoFocus
                />
              </InputGroup>
              <div className="agent-attachment-picker__list">
                {filteredAttachableFiles.length > 0 ? (
                  filteredAttachableFiles.map(file => {
                    const selected = selectedAttachmentIds.has(file.id)
                    const FileIcon =
                      file.kind === 'pdf' ? FileText : FileImage
                    return (
                      <Button
                        className="agent-attachment-picker__item tw:grid tw:h-auto tw:w-full tw:grid-cols-[18px_minmax(0,1fr)_18px] tw:justify-stretch tw:text-left"
                        type="button"
                        variant="ghost"
                        key={file.id}
                        disabled={selected || attachmentLimitReached}
                        onClick={() => addAttachment(file)}
                      >
                        <FileIcon aria-hidden="true" />
                        <span>
                          <span className="agent-attachment-picker__name">
                            {file.name}
                          </span>
                          <span className="agent-attachment-picker__path">
                            {file.path}
                          </span>
                        </span>
                        {selected && <Check />}
                      </Button>
                    )
                  })
                ) : (
                  <span className="agent-attachment-picker__empty">
                    {t('agent_no_supported_project_images')}
                  </span>
                )}
              </div>
            </PopoverContent>
          </Popover>

          {isRunning ? (
            <Badge variant="outline" aria-live="polite">
              {t('agent_run_seconds', { seconds: runSeconds })}
            </Badge>
          ) : statusMessage ? (
            <Badge variant="secondary" aria-live="polite">
              {statusMessage}
            </Badge>
          ) : null}

          <Button
            type={isRunning || isWaitingForReview ? 'button' : 'submit'}
            variant={isRunning ? 'destructive' : 'default'}
            size="icon-sm"
            className="agent-input__send"
            disabled={
              isWaitingForReview ||
              (!isRunning &&
                (disabled || (!value.trim() && attachments.length === 0)))
            }
            aria-label={
              isWaitingForReview
                ? t('agent_review_required')
                : isRunning
                  ? t('agent_stop')
                  : t('agent_send_message')
            }
            onClick={isRunning ? onStop : undefined}
          >
            {isRunning ? <Square /> : <ArrowUp />}
          </Button>
        </div>
      </div>

      {attachmentError && (
        <div className="agent-input__attachment-error" role="alert">
          {attachmentError}
        </div>
      )}

      <AgentStatusPanel
        disabled={disabled}
        permissionMode={permissionMode}
        agentMode={agentMode}
        contextBudget={contextBudget}
        onPermissionModeChange={onPermissionModeChange}
        onAgentModeChange={onAgentModeChange}
      />
    </form>
  )
}
