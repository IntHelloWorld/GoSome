import MaterialIcon from '@/shared/components/material-icon'
import OLIconButton from '@/shared/components/ol/ol-icon-button'
import OLTooltip from '@/shared/components/ol/ol-tooltip'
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

function getToolActivityLabel(activity: AgentToolActivity) {
  if (activity.name === 'loadSkill') {
    const name =
      typeof activity.input?.name === 'string' ? activity.input.name.trim() : ''
    return name ? `Loading ${name} skill` : 'Loading skill'
  }

  if (activity.name === 'readSource') {
    const path =
      typeof activity.input?.path === 'string' ? activity.input.path.trim() : ''
    if (path) {
      return `Read ${path}`
    }
    const target = formatInputList(activity.input?.blockIds)
    return target ? `Read ${target} block` : 'Read source block'
  }

  if (activity.name === 'searchSource') {
    const query =
      typeof activity.input?.query === 'string'
        ? activity.input.query.trim()
        : ''
    return query ? `Searching "${query}"` : 'Searching source'
  }

  if (activity.name === 'editSummary') {
    const blockId =
      typeof activity.input?.blockId === 'string' ? activity.input.blockId : ''
    return blockId ? `Editing ${blockId} summary` : 'Editing summary'
  }

  if (activity.name === 'createDoc') {
    const path =
      typeof activity.input?.path === 'string' ? activity.input.path.trim() : ''
    return path ? `Creating ${path}` : 'Creating document'
  }

  if (activity.name === 'deleteDoc') {
    const path =
      typeof activity.input?.path === 'string' ? activity.input.path.trim() : ''
    return path ? `Deleting ${path}` : 'Deleting document'
  }

  if (activity.name === 'compileLatex') {
    return 'Compiling LaTeX'
  }

  if (activity.name === 'renderPdfImages') {
    return 'Rendering PDF pages'
  }

  if (activity.name === 'analyzeImages') {
    return 'Analyzing PDF images'
  }

  if (activity.name === 'locatePdfPagesForSourceBlock') {
    return 'Locating PDF pages'
  }

  if (activity.name === 'insertBlock') {
    const targetBlockId =
      typeof activity.input?.targetBlockId === 'string'
        ? activity.input.targetBlockId
        : ''
    return targetBlockId
      ? `Inserting block near ${targetBlockId}`
      : 'Inserting block'
  }

  if (activity.name === 'deleteBlock') {
    const blockId =
      typeof activity.input?.blockId === 'string' ? activity.input.blockId : ''
    return blockId ? `Deleting ${blockId} block` : 'Deleting block'
  }

  if (activity.name === 'apply_patch') {
    return 'Editing source'
  }

  return `Using ${activity.name}`
}

function AgentToolActivities({
  activities,
}: {
  activities: AgentToolActivity[]
}) {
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
          <MaterialIcon
            type={getActivityIcon(activity)}
            className={
              activity.status === 'running'
                ? 'agent-tool-activity__sync'
                : undefined
            }
          />
          <span>{getToolActivityLabel(activity)}</span>
        </div>
      ))}
      {running && <span className="visually-hidden">Tool running</span>}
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

function formatCompileEntry(entry: AgentCompileResult['entries'][number]) {
  const parts = [
    entry.file,
    typeof entry.line === 'number' ? String(entry.line) : undefined,
    typeof entry.column === 'number' ? String(entry.column) : undefined,
  ].filter(Boolean)

  const location = parts.length ? parts.join(':') : entry.level
  return `${location}: ${entry.message || '(empty log message)'}`
}

function getCompileLogText(result: AgentCompileResult) {
  if (result.entries.length > 0) {
    return result.entries.map(formatCompileEntry).join('\n')
  }

  return 'No compile errors or warnings.'
}

function AgentCompileCard({ result }: { result: AgentCompileResult }) {
  const tone = getCompileCardTone(result)

  return (
    <div
      className={`agent-diff-card agent-compile-card agent-compile-card--${tone}`}
    >
      <div className="agent-diff-card__header agent-compile-card__header">
        <span className="agent-diff-card__header-main">
          <span className="agent-diff-card__title">
            LaTeX compile: {result.status}
          </span>
        </span>
        <span
          className="agent-compile-card__summary"
          aria-label="Compile summary"
        >
          <span>{result.errorCount} errors</span>
          <span>{result.warningCount} warnings</span>
          <span>{result.typesettingCount} info</span>
        </span>
      </div>

      <div className="agent-compile-card__body">
        <div className="agent-compile-card__meta">
          <span
            className={`agent-compile-card__status agent-compile-card__status--${tone}`}
          >
            <MaterialIcon
              type={
                tone === 'success'
                  ? 'check_circle'
                  : tone === 'warning'
                    ? 'warning'
                    : 'error'
              }
            />
            {result.pdfGenerated ? 'PDF generated' : 'PDF not generated'}
          </span>
          {typeof result.pdfPageCount === 'number' && (
            <span>
              {result.pdfPageCount} page
              {result.pdfPageCount === 1 ? '' : 's'}
            </span>
          )}
          {result.pdfPageCountError && (
            <span>{result.pdfPageCountError.message}</span>
          )}
          {result.stoppedOnFirstError && <span>Stopped on first error</span>}
        </div>

        <pre className="agent-compile-card__log">{getCompileLogText(result)}</pre>
      </div>
    </div>
  )
}

function getPatchConflictStatusText(conflict: AgentPatchConflictPrompt) {
  if (conflict.status === 'retrying') {
    return 'Continuing with the latest context'
  }

  if (conflict.status === 'cancelled') {
    return 'Agent run cancelled'
  }

  return 'The target source or Composer context changed before this edit could finish'
}

function AgentPatchConflictCard({
  conflict,
  onDecision,
}: {
  conflict: AgentPatchConflictPrompt
  onDecision?: (decision: 'continue' | 'cancel') => void
}) {
  const pending = conflict.status === 'pending'

  return (
    <div className="agent-patch-conflict-card">
      <span className="agent-patch-conflict-card__icon" aria-hidden="true">
        !
      </span>
      <div className="agent-patch-conflict-card__content">
        <div className="agent-patch-conflict-card__title">
          Context changed
        </div>
        <div className="agent-patch-conflict-card__message">
          {getPatchConflictStatusText(conflict)}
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
            <MaterialIcon type="refresh" />
            <span>Retry</span>
          </button>
          <button
            type="button"
            className="agent-patch-conflict-card__button"
            onClick={() => onDecision('cancel')}
          >
            <MaterialIcon type="close" />
            <span>Cancel</span>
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

function AgentThinkingMessage() {
  return (
    <div className="agent-thinking" aria-label="Thinking" aria-live="polite">
      <span className="agent-thinking__dots" aria-hidden="true">
        <span />
        <span />
        <span />
      </span>
    </div>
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
          <MaterialIcon type="error" unfilled />
          <AgentMarkdown content={message.content ?? ''} />
        </div>
      )}

      {message.kind === 'thinking' && (
        <div className="agent-message__content">
          <AgentThinkingMessage />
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
              description="Edit"
              overlayProps={{ delay: 250 }}
            >
              <OLIconButton
                onClick={onEdit}
                variant="link"
                size="sm"
                accessibilityLabel="Edit"
                className="agent-message-action-button"
                icon="edit"
              />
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
