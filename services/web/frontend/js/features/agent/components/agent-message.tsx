import AppIcon from '@/shared/components/app-icon'
import OLTooltip from '@/shared/components/ol/ol-tooltip'
import { Button } from '@/shared/components/ui/button'
import type {
  AgentChatMessage,
  AgentCompileResult,
  AgentPatchConflictPrompt,
  AgentToolActivity,
  AgentVisualAttachment,
} from '../types/agent'
import { AgentCopyButton } from './agent-copy-button'
import { AgentDiffCard } from './agent-diff-card'
import { AgentMarkdown } from './agent-markdown'
import { AgentAttachmentPreview } from './agent-attachment-preview'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'

function formatInputList(value: unknown) {
  if (!Array.isArray(value)) {
    return null
  }

  const items = value.filter((item): item is string => typeof item === 'string')
  if (items.length === 0) {
    return null
  }

  return items.length === 1 ? items[0] : `${items[0]} +${items.length - 1}`
}

function getToolActivityLabel(activity: AgentToolActivity, t: TFunction) {
  if (activity.name === 'loadSkill') {
    const name =
      typeof activity.input?.name === 'string' ? activity.input.name.trim() : ''
    return name
      ? t('agent_tool_loading_named_skill', { name })
      : t('agent_tool_loading_skill')
  }

  if (activity.name === 'readSource') {
    const path =
      typeof activity.input?.path === 'string' ? activity.input.path.trim() : ''
    if (path) {
      return t('agent_tool_read_path', { path })
    }
    const target = formatInputList(activity.input?.blockIds)
    return target
      ? t('agent_tool_read_block', { target })
      : t('agent_tool_read_source_block')
  }

  if (activity.name === 'searchSource') {
    const query =
      typeof activity.input?.query === 'string'
        ? activity.input.query.trim()
        : ''
    return query
      ? t('agent_tool_searching_query', { query })
      : t('agent_tool_searching_source')
  }

  if (activity.name === 'editSummary') {
    const blockId =
      typeof activity.input?.blockId === 'string' ? activity.input.blockId : ''
    return blockId
      ? t('agent_tool_editing_block_summary', { id: blockId })
      : t('agent_tool_editing_summary')
  }

  if (activity.name === 'createDoc') {
    const path =
      typeof activity.input?.path === 'string' ? activity.input.path.trim() : ''
    return path
      ? t('agent_tool_creating_path', { path })
      : t('agent_tool_creating_document')
  }

  if (activity.name === 'deleteDoc') {
    const path =
      typeof activity.input?.path === 'string' ? activity.input.path.trim() : ''
    return path
      ? t('agent_tool_deleting_path', { path })
      : t('agent_tool_deleting_document')
  }

  if (activity.name === 'compileLatex') {
    return t('agent_tool_compiling_latex')
  }

  if (activity.name === 'renderPdfImages') {
    return t('agent_tool_rendering_pdf_pages')
  }

  if (activity.name === 'analyzeImages') {
    return t('agent_tool_analyzing_pdf_images')
  }

  if (activity.name === 'analyzeProjectImages') {
    return t('agent_tool_analyzing_project_images')
  }

  if (activity.name === 'locatePdfPagesForSourceBlock') {
    return t('agent_tool_locating_pdf_pages')
  }

  if (activity.name === 'insertBlock') {
    const targetBlockId =
      typeof activity.input?.targetBlockId === 'string'
        ? activity.input.targetBlockId
        : ''
    return targetBlockId
      ? t('agent_tool_inserting_block_near', { id: targetBlockId })
      : t('agent_tool_inserting_block')
  }

  if (activity.name === 'deleteBlock') {
    const blockId =
      typeof activity.input?.blockId === 'string' ? activity.input.blockId : ''
    return blockId
      ? t('agent_tool_deleting_block_id', { id: blockId })
      : t('agent_tool_deleting_block')
  }

  if (activity.name === 'apply_patch') {
    return t('agent_tool_editing_source')
  }

  return t('agent_tool_using', { name: activity.name })
}

function AgentToolActivities({
  activities,
}: {
  activities: AgentToolActivity[]
}) {
  const { t } = useTranslation()
  const running = activities.some(activity => activity.status === 'running')
  const getActivityIcon = (activity: AgentToolActivity) => {
    if (activity.status === 'running') {
      return 'sync'
    }

    return activity.status === 'failed' ? 'error' : 'build'
  }

  return (
    <div className="agent-tool-activity-list">
      {activities.map(activity => (
        <div className="agent-tool-activity" key={activity.id}>
          <AppIcon
            name={getActivityIcon(activity)}
            className={
              activity.status === 'running'
                ? 'agent-tool-activity__sync'
                : undefined
            }
          />
          <span>{getToolActivityLabel(activity, t)}</span>
        </div>
      ))}
      {running && (
        <span className="tw:sr-only">{t('agent_tool_running')}</span>
      )}
    </div>
  )
}

function getCompileCardTone(result: AgentCompileResult) {
  if (result.errorCount > 0 || !result.pdfGenerated) {
    return 'error'
  }

  if (
    result.warningCount > 0 ||
    result.stoppedOnFirstError ||
    result.pdfPageCountError
  ) {
    return 'warning'
  }

  return 'success'
}

function formatCompileEntry(
  entry: AgentCompileResult['entries'][number],
  t: TFunction
) {
  const parts = [
    entry.file,
    typeof entry.line === 'number' ? String(entry.line) : undefined,
    typeof entry.column === 'number' ? String(entry.column) : undefined,
  ].filter(Boolean)

  const location = parts.length ? parts.join(':') : entry.level
  return `${location}: ${entry.message || t('agent_compile_empty_log_message')}`
}

function getCompileLogText(result: AgentCompileResult, t: TFunction) {
  if (result.entries.length > 0) {
    return result.entries.map(entry => formatCompileEntry(entry, t)).join('\n')
  }

  return t('agent_compile_no_errors_or_warnings')
}

function getCompileStatusText(status: string, t: TFunction) {
  if (status === 'success') {
    return t('agent_compile_status_success')
  }
  if (status === 'stopped-on-first-error') {
    return t('agent_compile_status_stopped')
  }
  if (status === 'error') {
    return t('agent_compile_status_error')
  }
  return status
}

function AgentCompileCard({ result }: { result: AgentCompileResult }) {
  const { t } = useTranslation()
  const tone = getCompileCardTone(result)

  return (
    <div
      className={`agent-diff-card agent-compile-card agent-compile-card--${tone}`}
    >
      <div className="agent-diff-card__header agent-compile-card__header">
        <span className="agent-diff-card__header-main">
          <span className="agent-diff-card__title">
            {t('agent_compile_title', {
              status: getCompileStatusText(result.status, t),
            })}
          </span>
        </span>
        <span
          className="agent-compile-card__summary"
          aria-label={t('agent_compile_summary')}
        >
          <span>
            {t('agent_compile_error_count', {
              count: result.errorCount,
            })}
          </span>
          <span>
            {t('agent_compile_warning_count', {
              count: result.warningCount,
            })}
          </span>
          <span>
            {t('agent_compile_info_count', {
              count: result.typesettingCount,
            })}
          </span>
        </span>
      </div>

      <div className="agent-compile-card__body">
        <div className="agent-compile-card__meta">
          <span
            className={`agent-compile-card__status agent-compile-card__status--${tone}`}
          >
            <AppIcon
              name={
                tone === 'success'
                  ? 'check_circle'
                  : tone === 'warning'
                    ? 'warning'
                    : 'error'
              }
            />
            {t(
              result.pdfGenerated
                ? 'agent_compile_pdf_generated'
                : 'agent_compile_pdf_not_generated'
            )}
          </span>
          {typeof result.pdfPageCount === 'number' && (
            <span>
              {t('agent_compile_page_count', {
                count: result.pdfPageCount,
              })}
            </span>
          )}
          {result.pdfPageCountError && (
            <span>{result.pdfPageCountError.message}</span>
          )}
          {result.stoppedOnFirstError && (
            <span>{t('agent_compile_stopped_on_first_error')}</span>
          )}
        </div>

        <pre className="agent-compile-card__log">
          {getCompileLogText(result, t)}
        </pre>
      </div>
    </div>
  )
}

function getPatchConflictStatusText(
  conflict: AgentPatchConflictPrompt,
  t: TFunction
) {
  if (conflict.status === 'retrying') {
    return t('agent_context_continuing_with_latest')
  }

  if (conflict.status === 'cancelled') {
    return t('agent_run_cancelled')
  }

  return t('agent_context_changed_before_edit')
}

function AgentPatchConflictCard({
  conflict,
  onDecision,
}: {
  conflict: AgentPatchConflictPrompt
  onDecision?: (decision: 'continue' | 'cancel') => void
}) {
  const { t } = useTranslation()
  const pending = conflict.status === 'pending'

  return (
    <div className="agent-patch-conflict-card">
      <span className="agent-patch-conflict-card__icon" aria-hidden="true">
        !
      </span>
      <div className="agent-patch-conflict-card__content">
        <div className="agent-patch-conflict-card__title">
          {t('agent_context_changed')}
        </div>
        <div className="agent-patch-conflict-card__message">
          {getPatchConflictStatusText(conflict, t)}
        </div>
        <div className="agent-patch-conflict-card__path">{conflict.path}</div>
      </div>
      {pending && onDecision && (
        <div className="agent-patch-conflict-card__actions">
          <button
            type="button"
            className="agent-patch-conflict-card__button agent-patch-conflict-card__button--continue"
            onClick={() => onDecision('continue')}
          >
            <AppIcon name="refresh" />
            <span>{t('agent_retry')}</span>
          </button>
          <button
            type="button"
            className="agent-patch-conflict-card__button"
            onClick={() => onDecision('cancel')}
          >
            <AppIcon name="close" />
            <span>{t('cancel')}</span>
          </button>
        </div>
      )}
    </div>
  )
}

function AgentStatusMessage({
  message,
  onReviewOperation,
  onPatchConflictDecision,
}: {
  message: AgentChatMessage
  onReviewOperation?: (
    operationId: string,
    reviewDecision: 'approved' | 'rejected'
  ) => boolean | Promise<boolean>
  onPatchConflictDecision?: (decision: 'continue' | 'cancel') => void
}) {
  const hasActivities = Boolean(message.toolActivities?.length)
  const hasOperations = Boolean(message.operations?.length)
  const hasCompileResult = Boolean(message.compileResult)
  const hasPatchConflict = Boolean(message.patchConflict)
  const statusText = hasPatchConflict ? '' : message.content || ''

  if (
    !statusText &&
    !hasActivities &&
    !hasOperations &&
    !hasCompileResult &&
    !hasPatchConflict
  ) {
    return null
  }

  return (
    <div className="agent-status-run">
      {statusText && (
        <div className="agent-status-run__summary">
          <AgentMarkdown content={statusText} />
        </div>
      )}
      {hasActivities && (
        <AgentToolActivities activities={message.toolActivities ?? []} />
      )}
      {message.compileResult && (
        <AgentCompileCard result={message.compileResult} />
      )}
      {message.patchConflict && (
        <AgentPatchConflictCard
          conflict={message.patchConflict}
          onDecision={onPatchConflictDecision}
        />
      )}
      {hasOperations && (
        <div className="agent-status-run__operations">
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

function AgentReasoningMessage({
  content,
  pending,
}: {
  content?: string
  pending: boolean
}) {
  const { t } = useTranslation()
  const hasSummary = Boolean(content?.trim())

  if (pending) {
    return (
      <div
        className="agent-reasoning agent-reasoning--pending"
        aria-label={t('agent_thinking')}
        aria-live="polite"
      >
        <div className="agent-reasoning__header">
          <span className="agent-reasoning__label">{t('agent_thinking')}</span>
          <span className="agent-thinking__dots" aria-hidden="true">
            <span />
            <span />
            <span />
          </span>
        </div>
        {hasSummary && (
          <div className="agent-reasoning__content">
            <AgentMarkdown content={content ?? ''} />
          </div>
        )}
      </div>
    )
  }

  if (!hasSummary) {
    return null
  }

  return (
    <details className="agent-reasoning agent-reasoning--complete">
      <summary className="agent-reasoning__toggle">
        <AppIcon
          className="agent-reasoning__chevron"
          name="chevron_right"
        />
        <span className="agent-reasoning__label">
          {t('agent_thinking_complete')}
        </span>
      </summary>
      <div className="agent-reasoning__content">
        <AgentMarkdown content={content ?? ''} />
      </div>
    </details>
  )
}

export function AgentMessage({
  message,
  onReviewOperation,
  onPatchConflictDecision,
  copyContent,
  onEdit,
  onOpenAttachmentPreview,
}: {
  message: AgentChatMessage
  onReviewOperation?: (
    operationId: string,
    reviewDecision: 'approved' | 'rejected'
  ) => boolean | Promise<boolean>
  onPatchConflictDecision?: (decision: 'continue' | 'cancel') => void
  copyContent?: string
  onEdit?: () => void
  onOpenAttachmentPreview?: (attachment: AgentVisualAttachment) => void
}) {
  const { t } = useTranslation()

  if (
    message.kind === 'text' &&
    !message.content?.trim() &&
    !message.attachments?.length
  ) {
    return null
  }

  return (
    <div className={`agent-message agent-message--${message.role}`}>
      {message.kind === 'text' && (
        <div className="agent-message__content">
          {message.role === 'user' ? (
            <>
              <AgentAttachmentPreview
                attachments={message.attachments ?? []}
                onOpenPreview={onOpenAttachmentPreview}
              />
              {message.content && (
                <span className="agent-message__plain-text">
                  {message.content}
                </span>
              )}
            </>
          ) : (
            <AgentMarkdown content={message.content ?? ''} />
          )}
        </div>
      )}

      {message.kind === 'status' && (
        <div className="agent-message__status">
          <AgentStatusMessage
            message={message}
            onReviewOperation={onReviewOperation}
            onPatchConflictDecision={onPatchConflictDecision}
          />
        </div>
      )}

      {message.kind === 'error' && (
        <div className="agent-message__error">
          <AppIcon name="error" />
          <AgentMarkdown content={message.content ?? ''} />
        </div>
      )}

      {message.kind === 'thinking' && (
        <div className="agent-message__content">
          <AgentReasoningMessage content={message.content} pending />
        </div>
      )}

      {message.kind === 'reasoning' && (
        <div className="agent-message__content">
          <AgentReasoningMessage content={message.content} pending={false} />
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

      {(copyContent || onEdit) && (
        <div className="agent-message__actions agent-message__actions--user">
          {onEdit && (
            <OLTooltip
              id={`agent-edit-message-${message.id}`}
              description={t('edit')}
              overlayProps={{ delay: 250 }}
            >
              <Button
                type="button"
                onClick={onEdit}
                variant="ghost"
                size="icon-xs"
                aria-label={t('edit')}
                className="agent-message-action-button"
              >
                <AppIcon name="edit" />
              </Button>
            </OLTooltip>
          )}
          {copyContent && (
            <AgentCopyButton
              content={copyContent}
              tooltipId={`agent-copy-message-${message.id}`}
            />
          )}
        </div>
      )}
    </div>
  )
}
