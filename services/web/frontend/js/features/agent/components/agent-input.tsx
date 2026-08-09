import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type KeyboardEvent,
  type PointerEvent,
} from 'react'
import { useTranslation } from 'react-i18next'
import classnames from 'classnames'
import OLButton from '@/shared/components/ol/ol-button'
import OLTooltip from '@/shared/components/ol/ol-tooltip'
import MaterialIcon from '@/shared/components/material-icon'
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

type AgentStatusMenu = 'mode' | 'access' | 'model'

const MODE_OPTIONS: Array<{
  labelKey: string
  value: AgentMode
  icon: string
}> = [
  { labelKey: 'agent_mode_reader', value: 'reader', icon: 'menu_book' },
  { labelKey: 'agent_mode_writer', value: 'writer', icon: 'edit' },
  { labelKey: 'agent_mode_composer', value: 'composer', icon: 'account_tree' },
  { labelKey: 'agent_mode_compile', value: 'compile', icon: 'build' },
]
const ACCESS_OPTIONS: Array<{
  labelKey: string
  shortLabelKey: string
  value: AgentPermissionMode
  icon: string
}> = [
  {
    labelKey: 'agent_access_interactive',
    shortLabelKey: 'agent_access_interactive_short',
    value: 'interactive',
    icon: 'rule',
  },
  {
    labelKey: 'agent_access_autonomous',
    shortLabelKey: 'agent_access_autonomous_short',
    value: 'autonomous',
    icon: 'bolt',
  },
]
const TEXTAREA_MIN_ROWS = 3
const TEXTAREA_MAX_ROWS = 10
const MIN_SCROLL_THUMB_HEIGHT = 24

function AgentStatusMenu({
  activeValue,
  options,
  onSelect,
}: {
  activeValue: string
  options: string[] | Array<{ label: string; value: string; icon?: string }>
  onSelect: (value: string) => void
}) {
  return (
    <span className="agent-status-menu" role="menu">
      {options.map(option => {
        const label = typeof option === 'string' ? option : option.label
        const value = typeof option === 'string' ? option : option.value
        const icon = typeof option === 'string' ? null : option.icon
        return (
          <button
            className={classnames('agent-status-menu__item', {
              'agent-status-menu__item--active': value === activeValue,
            })}
            key={value}
            type="button"
            role="menuitemradio"
            aria-checked={value === activeValue}
            onClick={() => onSelect(value)}
          >
            {icon && <MaterialIcon type={icon} />}
            <span>{label}</span>
            {value === activeValue && <MaterialIcon type="check" />}
          </button>
        )
      })}
    </span>
  )
}

function formatTokenCount(value?: number) {
  if (typeof value !== 'number') {
    return '--'
  }

  if (value >= 1000) {
    return `${Math.round(value / 1000)}k`
  }

  return String(value)
}

function formatPercent(value?: number) {
  if (typeof value !== 'number') {
    return '--'
  }

  return `${Math.round(value * 100)}%`
}

function ContextDetails({
  contextBudget,
}: {
  contextBudget?: AgentContextBudget
}) {
  const { t } = useTranslation()

  if (!contextBudget) {
    return (
      <span className="agent-status-tooltip-detail">
        <span className="agent-status-tooltip-detail__title">
          {t('agent_context_window')}
        </span>
        <span>{t('agent_no_usage_yet')}</span>
      </span>
    )
  }

  return (
    <span className="agent-status-tooltip-detail">
      <span className="agent-status-tooltip-detail__title">
        {t('agent_context_window')}
      </span>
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
      <span>
        {t('agent_model_name', {
          model: contextBudget.model
            ? t(`agent_model_${contextBudget.model}`)
            : t('unknown'),
        })}
      </span>
    </span>
  )
}

function QuotaDetails() {
  const { t } = useTranslation()

  return (
    <span className="agent-status-tooltip-detail">
      <span className="agent-status-tooltip-detail__title">
        {t('agent_model_quota')}
      </span>
      <span className="agent-status-tooltip-detail__row agent-status-tooltip-detail__row--week">
        {t('agent_weekly_quota_remaining', { percent: '-%' })}
      </span>
      <span className="agent-status-tooltip-detail__row agent-status-tooltip-detail__row--month">
        {t('agent_monthly_quota_remaining', { percent: '-%' })}
      </span>
      <span>{t('agent_quota_reset_estimate')}</span>
    </span>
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
  const [openMenu, setOpenMenu] = useState<AgentStatusMenu | null>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const modeOptions = MODE_OPTIONS.map(option => ({
    ...option,
    label: t(option.labelKey),
  }))
  const accessOptions = ACCESS_OPTIONS.map(option => ({
    ...option,
    label: t(option.labelKey),
    shortLabel: t(option.shortLabelKey),
  }))
  const selectedAccess = accessOptions.find(
    option => option.value === permissionMode
  )
  const selectedMode = modeOptions.find(option => option.value === agentMode)
  const modelOptions = getAgentModelOptions(t)
  const selectedModel =
    modelOptions.find(option => option.value === defaultModelId) ??
    modelOptions[0]
  const contextPercent = formatPercent(contextBudget?.usedRatio)
  const contextRingValue =
    typeof contextBudget?.usedRatio === 'number'
      ? `${Math.round(contextBudget.usedRatio * 100)}%`
      : '0%'

  const toggleMenu = useCallback(
    (menu: AgentStatusMenu) => {
      if (disabled) return
      setOpenMenu(current => (current === menu ? null : menu))
    },
    [disabled]
  )

  useEffect(() => {
    if (!openMenu) return

    const handleClickOutside = (event: MouseEvent) => {
      if (
        panelRef.current &&
        !panelRef.current.contains(event.target as Node)
      ) {
        setOpenMenu(null)
      }
    }

    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [openMenu])

  return (
    <div
      ref={panelRef}
      className="agent-status-panel"
      aria-label={t('agent_status')}
    >
      <span className="agent-status-panel__slot agent-status-panel__slot--mode">
        <OLTooltip
          id="agent-status-mode"
          description={t('agent_switch_mode')}
          overlayProps={{ placement: 'top' }}
          tooltipProps={{ className: 'agent-status-tooltip' }}
        >
          <button
            className="agent-status-panel__item agent-status-panel__item--mode"
            type="button"
            disabled={disabled}
            onClick={() => toggleMenu('mode')}
            aria-expanded={openMenu === 'mode'}
          >
            <MaterialIcon type={selectedMode?.icon ?? 'edit'} />
            <span className="agent-status-panel__value">
              {selectedMode?.label}
            </span>
          </button>
        </OLTooltip>
        {openMenu === 'mode' && (
          <AgentStatusMenu
            activeValue={agentMode}
            options={modeOptions}
            onSelect={value => {
              onAgentModeChange(value as AgentMode)
              setOpenMenu(null)
            }}
          />
        )}
      </span>

      <span className="agent-status-panel__slot">
        <OLTooltip
          id="agent-status-access"
          description={t('agent_choose_access')}
          overlayProps={{ placement: 'top' }}
          tooltipProps={{ className: 'agent-status-tooltip' }}
        >
          <button
            className="agent-status-panel__item"
            type="button"
            disabled={disabled}
            onClick={() => toggleMenu('access')}
            aria-expanded={openMenu === 'access'}
          >
            <MaterialIcon type={selectedAccess?.icon ?? 'rule'} />
            <span className="agent-status-panel__value">
              {selectedAccess?.shortLabel}
            </span>
          </button>
        </OLTooltip>
        {openMenu === 'access' && (
          <AgentStatusMenu
            activeValue={permissionMode}
            options={accessOptions}
            onSelect={value => {
              onPermissionModeChange(value as AgentPermissionMode)
              setOpenMenu(null)
            }}
          />
        )}
      </span>

      <span className="agent-status-panel__slot">
        <OLTooltip
          id="agent-status-context"
          description={<ContextDetails contextBudget={contextBudget} />}
          overlayProps={{ placement: 'top' }}
          tooltipProps={{ className: 'agent-status-tooltip' }}
        >
          <button
            className="agent-status-panel__item agent-status-panel__item--context"
            type="button"
            disabled={disabled}
          >
            <MaterialIcon type="data_object" />
            <span className="agent-status-panel__value">{contextPercent}</span>
            <span
              className="agent-status-panel__ring agent-status-panel__ring--context"
              style={
                { '--agent-ring-value': contextRingValue } as CSSProperties
              }
              aria-hidden="true"
            >
              <span className="agent-status-panel__ring-core" />
            </span>
          </button>
        </OLTooltip>
      </span>

      <span className="agent-status-panel__slot">
        <OLTooltip
          id="agent-status-model"
          description={t('agent_choose_model')}
          overlayProps={{ placement: 'top' }}
          tooltipProps={{ className: 'agent-status-tooltip' }}
        >
          <button
            className="agent-status-panel__item"
            type="button"
            disabled={disabled}
            onClick={() => toggleMenu('model')}
            aria-expanded={openMenu === 'model'}
          >
            <MaterialIcon type="memory" />
            <span className="agent-status-panel__value">
              {selectedModel.label}
            </span>
          </button>
        </OLTooltip>
        {openMenu === 'model' && (
          <AgentStatusMenu
            activeValue={defaultModelId}
            options={modelOptions}
            onSelect={value => {
              setSettings({ defaultModelId: value })
              setOpenMenu(null)
            }}
          />
        )}
      </span>

      <span className="agent-status-panel__slot">
        <OLTooltip
          id="agent-status-quota"
          description={<QuotaDetails />}
          overlayProps={{ placement: 'top' }}
          tooltipProps={{ className: 'agent-status-tooltip' }}
        >
          <button
            className="agent-status-panel__item agent-status-panel__item--quota"
            type="button"
            disabled={disabled}
          >
            <MaterialIcon type="speed" />
            <span className="agent-status-panel__quota-values">
              <span className="agent-status-panel__quota-value agent-status-panel__quota-value--week">
                -%
              </span>
              <span className="agent-status-panel__quota-value agent-status-panel__quota-value--month">
                -%
              </span>
            </span>
            <span
              className="agent-status-panel__quota-ring"
              style={
                {
                  '--agent-week-quota': '0%',
                  '--agent-month-quota': '0%',
                } as CSSProperties
              }
              aria-hidden="true"
            >
              <span className="agent-status-panel__quota-ring-inner" />
            </span>
          </button>
        </OLTooltip>
      </span>
    </div>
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
  const [scrollbar, setScrollbar] = useState({
    visible: false,
    top: 0,
    height: MIN_SCROLL_THUMB_HEIGHT,
  })
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const attachmentButtonRef = useRef<HTMLButtonElement>(null)
  const attachmentPickerRef = useRef<HTMLDivElement>(null)
  const scrollbarTrackRef = useRef<HTMLSpanElement>(null)
  const dragStateRef = useRef<{
    pointerId: number
    startY: number
    startScrollTop: number
  } | null>(null)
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
    const files = query
      ? attachableFiles.filter(file => file.path.toLowerCase().includes(query))
      : attachableFiles
    return files.slice(0, 12)
  }, [attachableFiles, attachmentQuery])

  const updateScrollbar = useCallback(() => {
    const textarea = textareaRef.current
    if (!textarea || textarea.scrollHeight <= textarea.clientHeight) {
      setScrollbar(previous =>
        previous.visible
          ? { visible: false, top: 0, height: MIN_SCROLL_THUMB_HEIGHT }
          : previous
      )
      return
    }

    const trackHeight =
      scrollbarTrackRef.current?.clientHeight ?? textarea.clientHeight
    const thumbHeight = Math.max(
      (textarea.clientHeight / textarea.scrollHeight) * trackHeight,
      MIN_SCROLL_THUMB_HEIGHT
    )
    const maxScrollTop = textarea.scrollHeight - textarea.clientHeight
    const maxThumbTop = trackHeight - thumbHeight
    const thumbTop =
      maxScrollTop > 0 ? (textarea.scrollTop / maxScrollTop) * maxThumbTop : 0

    setScrollbar({
      visible: true,
      top: thumbTop,
      height: thumbHeight,
    })
  }, [])

  const scrollFromThumbDrag = useCallback(
    (clientY: number) => {
      const textarea = textareaRef.current
      const track = scrollbarTrackRef.current
      const dragState = dragStateRef.current
      if (!textarea || !track || !dragState) {
        return
      }

      const maxScrollTop = textarea.scrollHeight - textarea.clientHeight
      const maxThumbTop = track.clientHeight - scrollbar.height
      if (maxScrollTop <= 0 || maxThumbTop <= 0) {
        return
      }

      const pointerDelta = clientY - dragState.startY
      textarea.scrollTop =
        dragState.startScrollTop + (pointerDelta / maxThumbTop) * maxScrollTop
      updateScrollbar()
    },
    [scrollbar.height, updateScrollbar]
  )

  const handleScrollbarPointerDown = (event: PointerEvent<HTMLSpanElement>) => {
    const textarea = textareaRef.current
    if (!textarea) {
      return
    }

    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    dragStateRef.current = {
      pointerId: event.pointerId,
      startY: event.clientY,
      startScrollTop: textarea.scrollTop,
    }
  }

  const handleScrollbarPointerMove = (event: PointerEvent<HTMLSpanElement>) => {
    if (dragStateRef.current?.pointerId !== event.pointerId) {
      return
    }

    scrollFromThumbDrag(event.clientY)
  }

  const handleScrollbarPointerUp = (event: PointerEvent<HTMLSpanElement>) => {
    if (dragStateRef.current?.pointerId !== event.pointerId) {
      return
    }

    dragStateRef.current = null
    event.currentTarget.releasePointerCapture(event.pointerId)
  }

  const resizeTextarea = useCallback(() => {
    const textarea = textareaRef.current
    if (!textarea) {
      return
    }

    const style = window.getComputedStyle(textarea)
    const lineHeight = Number.parseFloat(style.lineHeight)
    const paddingTop = Number.parseFloat(style.paddingTop)
    const paddingBottom = Number.parseFloat(style.paddingBottom)
    const verticalPadding = paddingTop + paddingBottom
    const minHeight = lineHeight * TEXTAREA_MIN_ROWS + verticalPadding
    const maxHeight = lineHeight * TEXTAREA_MAX_ROWS + verticalPadding

    textarea.style.height = 'auto'
    const nextHeight = Math.min(
      Math.max(textarea.scrollHeight, minHeight),
      maxHeight
    )
    textarea.style.height = `${nextHeight}px`
    textarea.style.overflowY =
      textarea.scrollHeight > maxHeight ? 'scroll' : 'hidden'
    updateScrollbar()
  }, [updateScrollbar])

  useEffect(() => {
    resizeTextarea()
  }, [attachments.length, resizeTextarea, value])

  useEffect(() => {
    if (disabled) {
      setAttachmentPickerOpen(false)
    }
  }, [disabled])

  useEffect(() => {
    if (!attachmentPickerOpen) {
      return
    }

    const handleDocumentPointerDown = (event: globalThis.PointerEvent) => {
      const target = event.target as Node | null
      if (
        target &&
        (attachmentButtonRef.current?.contains(target) ||
          attachmentPickerRef.current?.contains(target))
      ) {
        return
      }

      setAttachmentPickerOpen(false)
    }

    document.addEventListener('pointerdown', handleDocumentPointerDown)
    return () => {
      document.removeEventListener('pointerdown', handleDocumentPointerDown)
    }
  }, [attachmentPickerOpen])

  useEffect(() => {
    if (!isRunning) {
      setRunSeconds(0)
      return
    }

    setRunSeconds(0)
    const startedAt = Date.now()
    const interval = window.setInterval(() => {
      setRunSeconds(Math.floor((Date.now() - startedAt) / 1000))
    }, 1000)

    return () => window.clearInterval(interval)
  }, [isRunning])

  const submitValue = useCallback(() => {
    const trimmed = value.trim()
    if ((!trimmed && attachments.length === 0) || disabled) {
      return
    }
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
      if (current.some(item => item.id === attachment.id)) {
        return current
      }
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

  const removeAttachment = (attachmentId: string) => {
    setAttachmentError('')
    setAttachments(current =>
      current.filter(attachment => attachment.id !== attachmentId)
    )
  }

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    if (isWaitingForReview) {
      return
    }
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

  return (
    <form className="agent-input" onSubmit={handleSubmit}>
      <AgentStatusPanel
        disabled={disabled}
        permissionMode={permissionMode}
        agentMode={agentMode}
        contextBudget={contextBudget}
        onPermissionModeChange={onPermissionModeChange}
        onAgentModeChange={onAgentModeChange}
      />
      <div className="agent-input__box">
        <AgentAttachmentPreview
          attachments={attachments}
          onRemove={removeAttachment}
          onOpenPreview={onOpenAttachmentPreview}
        />
        <textarea
          ref={textareaRef}
          className="agent-input__textarea"
          value={value}
          onChange={event => setValue(event.currentTarget.value)}
          onKeyDown={handleKeyDown}
          onScroll={updateScrollbar}
          placeholder={t('agent_ask_placeholder')}
          rows={TEXTAREA_MIN_ROWS}
          disabled={disabled}
        />
        {scrollbar.visible && (
          <span
            ref={scrollbarTrackRef}
            className="agent-input__scrollbar"
            aria-hidden="true"
          >
            <span
              className="agent-input__scrollbar-thumb"
              style={{
                height: `${scrollbar.height}px`,
                transform: `translateY(${scrollbar.top}px)`,
              }}
              onPointerDown={handleScrollbarPointerDown}
              onPointerMove={handleScrollbarPointerMove}
              onPointerUp={handleScrollbarPointerUp}
              onPointerCancel={handleScrollbarPointerUp}
            />
          </span>
        )}
        {attachmentPickerOpen && (
          <div
            className="agent-attachment-picker"
            id="agent-attachment-picker"
            ref={attachmentPickerRef}
          >
            <input
              className="agent-attachment-picker__search"
              type="search"
              value={attachmentQuery}
              onChange={event => setAttachmentQuery(event.currentTarget.value)}
              onKeyDown={event => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                }
              }}
              placeholder={t('agent_search_project_images')}
              autoFocus
            />
            <div className="agent-attachment-picker__list">
              {filteredAttachableFiles.length > 0 ? (
                filteredAttachableFiles.map(file => {
                  const selected = selectedAttachmentIds.has(file.id)
                  return (
                    <button
                      className="agent-attachment-picker__item"
                      type="button"
                      key={file.id}
                      disabled={selected || attachmentLimitReached}
                      onClick={() => addAttachment(file)}
                    >
                      <MaterialIcon
                        type={file.kind === 'pdf' ? 'picture_as_pdf' : 'image'}
                      />
                      <span>
                        <span className="agent-attachment-picker__name">
                          {file.name}
                        </span>
                        <span className="agent-attachment-picker__path">
                          {file.path}
                        </span>
                      </span>
                      {selected && <MaterialIcon type="check" />}
                    </button>
                  )
                })
              ) : (
                <span className="agent-attachment-picker__empty">
                  {t('agent_no_supported_project_images')}
                </span>
              )}
            </div>
          </div>
        )}
      </div>
      {attachmentError && (
        <div className="agent-input__attachment-error" role="alert">
          {attachmentError}
        </div>
      )}
      <div className="agent-input__actions">
        <button
          ref={attachmentButtonRef}
          type="button"
          className="agent-input__attach-button"
          aria-label={t('agent_insert_image_file')}
          aria-controls="agent-attachment-picker"
          aria-expanded={attachmentPickerOpen}
          disabled={disabled}
          onClick={() => {
            setAttachmentError('')
            setAttachmentPickerOpen(open => !open)
          }}
        >
          <MaterialIcon type="add" />
        </button>
        {isRunning && (
          <span className="agent-input__run-timer" aria-live="polite">
            {t('agent_run_seconds', { seconds: runSeconds })}
          </span>
        )}
        {isWaitingForReview && (
          <span className="agent-input__review-hint" aria-live="polite">
            {t('agent_review_diff')}
          </span>
        )}
        {statusHint && !isRunning && !isWaitingForReview && (
          <span className="agent-input__review-hint" aria-live="polite">
            {statusHint}
          </span>
        )}
        <OLButton
          variant="primary"
          size="sm"
          type={isRunning || isWaitingForReview ? 'button' : 'submit'}
          disabled={
            isWaitingForReview
              ? true
              : isRunning
                ? false
                : disabled || (!value.trim() && attachments.length === 0)
          }
          leadingIcon={
            isWaitingForReview
              ? 'priority_high'
              : isRunning
                ? 'stop'
                : 'arrow_upward'
          }
          className={classnames('agent-input__send', {
            'agent-input__send--stop': isRunning,
            'agent-input__send--review': isWaitingForReview,
          })}
          aria-label={
            isWaitingForReview
              ? t('agent_review_required')
              : isRunning
                ? t('agent_stop')
                : t('agent_send_message')
          }
          onClick={isRunning ? onStop : undefined}
        />
      </div>
    </form>
  )
}
