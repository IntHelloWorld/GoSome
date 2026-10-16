import React, {
  useState,
  useCallback,
  useRef,
  useEffect,
  useLayoutEffect,
} from 'react'
import { useTranslation } from 'react-i18next'
import type { ExtractedParagraph } from '@/features/block-structure'
import classnames from 'classnames'
import { getParagraphIcon } from '../utils/paragraph-icon'
import {
  calculateParagraphNumbering,
  formatParagraphNumber,
} from '../utils/paragraph-numbering'
import { useProjectBlocks } from '@/features/composer/context/project-blocks-context'
import SchemaPanelStatusIcon from './schema-panel-status-icon'
import { SchemaPanelAiButtons } from './schema-panel-ai-buttons'
import { useModalsContext } from '@/features/ide-react/context/modals-context'
import AppIcon from '@/shared/components/app-icon'
import OLButton from '@/shared/components/ol/ol-button'
import type { SummaryView } from '../utils/project-block-views'
import { useFigurePreviewOpener } from '../hooks/use-figure-preview-opener'
import { mergeSummaryDraftWithLatest } from '../utils/summary-ot-merge'
import { useAgentSettings } from '@/features/agent/hooks/use-agent-settings'
import { Badge } from '@/shared/components/ui/badge'
import { Button } from '@/shared/components/ui/button'
import { Textarea } from '@/shared/components/ui/textarea'

interface SchemaPanelSummaryProps {
  paragraph: ExtractedParagraph
  summary?: SummaryView
  allParagraphs?: ExtractedParagraph[]
  isLoading?: boolean
  onPrepareInsert: () => void
  onInsertText?: (text: string) => void
  onInsertChunk?: (chunk: string, isFirstChunk: boolean) => void
  onDeleteEntry?: () => void
}

export const SchemaPanelSummary: React.FC<SchemaPanelSummaryProps> = ({
  paragraph,
  summary,
  allParagraphs,
  isLoading = false,
  onPrepareInsert,
  onInsertText,
  onInsertChunk,
  onDeleteEntry,
}) => {
  const [summaryText, setSummaryText] = useState('')
  const [currentText, setCurrentText] = useState('')
  const [isContentExpanded, setIsContentExpanded] = useState(false)
  const [isContentOverflowing, setIsContentOverflowing] = useState(false)
  const contentRef = useRef<HTMLDivElement>(null)
  const editableRef = useRef<HTMLTextAreaElement>(null)
  const latestPersistedContentRef = useRef<string>('')
  const localEditBaseContentRef = useRef<string | null>(null)
  const pendingAutoSaveRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const {
    getBlockByParagraphId,
    getSummaryByParagraphId,
    deleteSummary,
    retrySummary,
    saveParagraphSummary,
    setParagraphSyncStatus,
  } = useProjectBlocks()
  const { summaryLanguage, bodyLanguage } = useAgentSettings()
  const { t } = useTranslation()
  const { showGenericConfirmModal } = useModalsContext()
  const openFigurePreview = useFigurePreviewOpener()

  const syncStatus = summary?.syncStatus ?? 'empty'
  const displayStatus =
    summary?.status === 'generating'
      ? 'generating'
      : summary?.status === 'error' || summary?.errorTarget
        ? 'error'
        : syncStatus
  const canRetry = Boolean(summary?.errorTarget)
  const streamingRef = useRef<HTMLDivElement>(null)

  const paragraphIcon = getParagraphIcon(paragraph)

  const numberingMap = allParagraphs
    ? calculateParagraphNumbering(allParagraphs)
    : new Map()
  const numbering = numberingMap.get(paragraph.id)
  const paragraphNumber = numbering ? formatParagraphNumber(numbering) : ''

  const isGenerating = summary?.status === 'generating'
  const isStreaming =
    isGenerating &&
    (typeof summary?.streamingText === 'string' ||
      typeof summary?.activityText === 'string')
  const streamingDisplayText = summary?.streamingText ?? currentText
  const hasParagraphText = paragraph.text.trim().length > 0
  const showEmptyState =
    !isStreaming &&
    (!summary ||
      (summary.syncStatus === 'empty' &&
        !summary.summary?.trim() &&
        summary.status !== 'error'))

  // 流式输出时自动滚动到底部
  useEffect(() => {
    if (isStreaming && streamingRef.current) {
      streamingRef.current.scrollTop = streamingRef.current.scrollHeight
    }
  }, [isStreaming, summary?.activityText, summary?.streamingText])

  useEffect(() => {
    setIsContentExpanded(false)
    setIsContentOverflowing(false)
  }, [paragraph.id])

  // Text entries are always editable, environment entries are read-only
  const isEditable = paragraph.type === 'paragraph'
  const environmentCaption = paragraph.caption?.trim() ?? ''
  const isFigure =
    paragraph.type === 'environment' && paragraph.environmentType === 'figure'
  const figurePreviewPath = isFigure ? paragraph.imagePaths?.[0] : undefined

  const clearPendingAutoSave = useCallback(() => {
    if (pendingAutoSaveRef.current) {
      clearTimeout(pendingAutoSaveRef.current)
      pendingAutoSaveRef.current = null
    }
  }, [])

  const saveSummaryContent = useCallback(
    async (content: string, options: { allowDeleteEmpty?: boolean } = {}) => {
      if (!isEditable) return

      const draftContent = content.trim()
      const currentSummary = getSummaryByParagraphId(paragraph.id) || summary
      const currentContent = (currentSummary?.summary ?? '').trim()
      const latestPersistedContent = currentSummary
        ? currentContent
        : latestPersistedContentRef.current
      const localEditBaseContent = localEditBaseContentRef.current
      const hasLocalEditBase = localEditBaseContent !== null
      const newContent =
        hasLocalEditBase && localEditBaseContent !== latestPersistedContent
          ? mergeSummaryDraftWithLatest(
              localEditBaseContent,
              draftContent,
              latestPersistedContent
            )
          : draftContent
      const baseSummary = latestPersistedContent

      if (newContent === latestPersistedContent) {
        localEditBaseContentRef.current = null
        setSummaryText(latestPersistedContent)
        setCurrentText(latestPersistedContent)
        return
      }

      if (newContent === '') {
        if (!options.allowDeleteEmpty) {
          return
        }

        const shouldKeepEmptySummary =
          !!currentSummary &&
          currentSummary.syncStatus === 'empty' &&
          !currentSummary.summary?.trim()

        if (!shouldKeepEmptySummary && currentSummary) {
          try {
            await deleteSummary(paragraph.id)
          } catch (error) {
            console.error('[SchemaPanel] Failed to delete summary:', error)
            return
          }
        }
        latestPersistedContentRef.current = ''
        localEditBaseContentRef.current = null
        return
      }

      const block = getBlockByParagraphId(paragraph.id)
      if (!block) {
        return
      }

      try {
        await saveParagraphSummary(block.id, newContent, { baseSummary })
        latestPersistedContentRef.current = newContent
        localEditBaseContentRef.current = null
        setSummaryText(newContent)
        setCurrentText(newContent)
      } catch (error) {
        console.error('[SchemaPanel] Failed to save summary:', error)
      }
    },
    [
      deleteSummary,
      getBlockByParagraphId,
      getSummaryByParagraphId,
      isEditable,
      paragraph.id,
      saveParagraphSummary,
      summary,
    ]
  )

  const handleStatusIconClick = useCallback(() => {
    if (canRetry) {
      retrySummary(
        paragraph.id,
        paragraph.text,
        summaryLanguage,
        bodyLanguage,
        undefined,
        undefined,
        undefined,
        paragraph.sectionTitle
      )
    }
  }, [
    bodyLanguage,
    canRetry,
    retrySummary,
    paragraph.id,
    paragraph.sectionTitle,
    paragraph.text,
    summaryLanguage,
  ])

  const handleFigurePreview = useCallback(
    (event: React.MouseEvent<HTMLButtonElement>) => {
      event.stopPropagation()

      if (!figurePreviewPath) {
        return
      }

      openFigurePreview(figurePreviewPath)
    },
    [figurePreviewPath, openFigurePreview]
  )

  const markLocalSummaryEdit = useCallback((value: string) => {
    const nextContent = value.trim()
    if (
      localEditBaseContentRef.current === null &&
      nextContent !== latestPersistedContentRef.current
    ) {
      localEditBaseContentRef.current = latestPersistedContentRef.current
    } else if (nextContent === latestPersistedContentRef.current) {
      localEditBaseContentRef.current = null
    }
  }, [])

  const handleTextareaChange = useCallback(
    (e: React.ChangeEvent<HTMLTextAreaElement>) => {
      const newValue = e.target.value
      markLocalSummaryEdit(newValue)
      setSummaryText(newValue)
      if (contentRef.current) {
        contentRef.current.innerText = newValue
      }
    },
    [markLocalSummaryEdit]
  )

  const resetContentScrollToTop = useCallback(() => {
    if (editableRef.current) {
      editableRef.current.scrollTop = 0
    }
    if (contentRef.current) {
      contentRef.current.scrollTop = 0
    }
    if (streamingRef.current) {
      streamingRef.current.scrollTop = 0
    }
  }, [])

  const handleExpandToggle = useCallback(() => {
    setIsContentExpanded(expanded => {
      const nextExpanded = !expanded
      if (!nextExpanded) {
        requestAnimationFrame(() => {
          resetContentScrollToTop()
        })
      }
      return nextExpanded
    })
  }, [resetContentScrollToTop])

  useEffect(() => {
    const previousPersistedContent = latestPersistedContentRef.current
    const hasPendingLocalEdit = localEditBaseContentRef.current !== null

    if (!summary) {
      latestPersistedContentRef.current = ''
      setSummaryText(text =>
        text === '' || text.trim() === previousPersistedContent ? '' : text
      )
      setCurrentText(text =>
        text === '' || text.trim() === previousPersistedContent ? '' : text
      )
      if (localEditBaseContentRef.current === previousPersistedContent) {
        localEditBaseContentRef.current = null
      }
      return
    }

    const persistedContent = summary.summary ?? ''
    latestPersistedContentRef.current = persistedContent.trim()

    if (hasPendingLocalEdit) {
      return
    }

    if (!persistedContent) {
      setSummaryText(text =>
        text === '' || text.trim() === previousPersistedContent ? '' : text
      )
      setCurrentText(text =>
        text === '' || text.trim() === previousPersistedContent ? '' : text
      )
      if (localEditBaseContentRef.current === previousPersistedContent) {
        localEditBaseContentRef.current = null
      }
      return
    }

    setSummaryText(text =>
      text === '' || text.trim() === previousPersistedContent
        ? persistedContent
        : text
    )
    setCurrentText(text =>
      text === '' || text.trim() === previousPersistedContent
        ? persistedContent
        : text
    )
  }, [summary])

  useEffect(() => {
    if (!isEditable || isStreaming || summary?.status === 'generating') {
      return
    }

    const content = showEmptyState ? summaryText : currentText
    const nextContent = content.trim()
    if (nextContent === latestPersistedContentRef.current) {
      localEditBaseContentRef.current = null
      return
    }

    clearPendingAutoSave()
    pendingAutoSaveRef.current = setTimeout(() => {
      pendingAutoSaveRef.current = null
      void saveSummaryContent(content, { allowDeleteEmpty: true })
    }, 1000)

    return clearPendingAutoSave
  }, [
    clearPendingAutoSave,
    currentText,
    isEditable,
    isStreaming,
    saveSummaryContent,
    showEmptyState,
    summary?.status,
    summaryText,
  ])

  useEffect(() => clearPendingAutoSave, [clearPendingAutoSave])

  useEffect(() => {
    if (!summary || !contentRef.current) {
      return
    }

    if (document.activeElement === contentRef.current) {
      return
    }

    const content = isEditable ? summary.summary : environmentCaption

    if (contentRef.current.innerText !== content) {
      contentRef.current.innerText = content
    }
  }, [environmentCaption, isEditable, summary])

  const measureContentOverflow = useCallback(() => {
    const element =
      editableRef.current ?? streamingRef.current ?? contentRef.current
    if (!element) {
      return false
    }

    return element.scrollHeight > element.clientHeight + 1
  }, [])

  useLayoutEffect(() => {
    const overflowing = measureContentOverflow()
    setIsContentOverflowing(overflowing)
  }, [
    currentText,
    summaryText,
    summary?.summary,
    summary?.streamingText,
    environmentCaption,
    isContentExpanded,
    isStreaming,
    showEmptyState,
    measureContentOverflow,
  ])

  const renderExpandToggle = () => {
    if (!isContentOverflowing) {
      return null
    }

    return (
      <div className="schema-panel-summary__expand-toggle">
        <OLButton
          variant="link"
          className="tw:h-auto tw:p-0 tw:text-[inherit]"
          onClick={handleExpandToggle}
        >
          {isContentExpanded ? t('show_less') : t('show_more')}
        </OLButton>
      </div>
    )
  }

  const renderActivityText = () => {
    if (!isGenerating || !summary?.activityText) {
      return null
    }

    return (
      <div className="schema-panel-summary__activity">
        <span className="schema-panel-summary__activity-icon">
          <AppIcon name="progress_activity" />
        </span>
        <span className="schema-panel-summary__activity-text">
          {summary.activityText}
        </span>
      </div>
    )
  }

  const renderHeader = () => (
    <>
      <div className="schema-panel-summary__meta">
        <span className="schema-panel-summary__type-icon">
          <AppIcon name={paragraphIcon} />
        </span>
        {paragraph.sectionTitle && (
          <span
            className="schema-panel-summary__section-title"
            title={paragraph.sectionTitle}
          >
            {paragraph.sectionTitle}
          </span>
        )}
        {paragraphNumber && (
          <Badge
            variant="secondary"
            className="schema-panel-summary__number tw:h-5 tw:px-1.5 tw:py-0 tw:text-[10px]"
          >
            {paragraphNumber}
          </Badge>
        )}
      </div>
      <div className="schema-panel-summary__actions">
        {isFigure && figurePreviewPath && (
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            className="schema-panel-summary__preview-btn"
            title={t('preview')}
            aria-label={t('preview')}
            onClick={handleFigurePreview}
          >
            <AppIcon name="visibility" />
          </Button>
        )}
        <SchemaPanelStatusIcon
          status={displayStatus}
          size={14}
          className={
            canRetry
              ? 'schema-panel-summary__status-icon--clickable'
              : undefined
          }
          onClick={handleStatusIconClick}
          onStatusChange={newStatus =>
            void setParagraphSyncStatus(paragraph.id, newStatus)
          }
          canChangeStatus={
            !!summary &&
            !!summary.summary?.trim() &&
            displayStatus !== 'generating' &&
            displayStatus !== 'error' &&
            syncStatus !== 'empty'
          }
          allowedStatuses={
            hasParagraphText ? undefined : ['synced', 'source_stale']
          }
        />
        {paragraph.containsSectionCommand && (
          <span
            className="schema-panel-summary__section-warning"
            title={t('schema_panel_section_command_warning')}
          >
            <AppIcon name="warning" />
          </span>
        )}
        {onDeleteEntry && (
          <Button
            type="button"
            variant="destructive"
            size="icon-xs"
            className="schema-panel-summary__delete-btn"
            title={t('schema_panel_delete_paragraph')}
            aria-label={t('schema_panel_delete_paragraph')}
            onClick={e => {
              e.stopPropagation()
              showGenericConfirmModal({
                title: t('schema_panel_delete_paragraph'),
                message: t('schema_panel_confirm_delete_paragraph'),
                confirmLabel: t('delete'),
                primaryVariant: 'danger',
                onConfirm: onDeleteEntry,
              })
            }}
          >
            <AppIcon name="close" />
          </Button>
        )}
      </div>
    </>
  )

  if (isLoading) {
    return (
      <div className="schema-panel-summary">
        <div className="schema-panel-summary__header">{renderHeader()}</div>
        <div className="schema-panel-summary__skeleton">
          <div className="schema-panel-summary__skeleton__line" />
          <div className="schema-panel-summary__skeleton__line" />
          <div className="schema-panel-summary__skeleton__line" />
          <div className="schema-panel-summary__skeleton__line" />
        </div>
        {paragraph.type === 'paragraph' && (
          <SchemaPanelAiButtons
            paragraphId={paragraph.id}
            paragraphText={paragraph.text}
            summary={undefined}
            disabled={true}
            onPrepareInsert={onPrepareInsert}
            onInsertText={onInsertText}
            onInsertChunk={onInsertChunk}
          />
        )}
      </div>
    )
  }

  if (showEmptyState) {
    return (
      <div className="schema-panel-summary">
        <div className="schema-panel-summary__header">{renderHeader()}</div>
        <Textarea
          ref={editableRef}
          className={classnames(
            'schema-panel-summary__empty-state-textarea',
            'schema-panel-summary__content--collapsible',
            'tw:rounded-md tw:bg-background tw:text-xs tw:md:text-xs',
            {
              'schema-panel-summary__empty-state-textarea--readonly':
                !isEditable,
              'schema-panel-summary__content--collapsed': !isContentExpanded,
            }
          )}
          placeholder={
            isEditable ? t('schema_panel_edit_placeholder') : undefined
          }
          value={isEditable ? summaryText : environmentCaption}
          onChange={e => {
            if (!isEditable) return
            handleTextareaChange(e)
            setCurrentText(e.target.value)
          }}
          onFocus={() => {
            if (isContentOverflowing) {
              setIsContentExpanded(true)
            }
          }}
          readOnly={!isEditable}
          aria-readonly={!isEditable}
          rows={3}
        />
        {renderExpandToggle()}
        {paragraph.type === 'paragraph' && (
          <div className="schema-panel-summary__empty-state-actions">
            <SchemaPanelAiButtons
              paragraphId={paragraph.id}
              paragraphText={paragraph.text}
              summary={currentText}
              disabled={!isEditable || !hasParagraphText}
              onPrepareInsert={onPrepareInsert}
              onInsertText={onInsertText}
              onInsertChunk={onInsertChunk}
              sectionTitle={paragraph.sectionTitle}
            />
          </div>
        )}
      </div>
    )
  }

  if (summary.errorTarget) {
    return (
      <div className="schema-panel-summary">
        <div className="schema-panel-summary__header">{renderHeader()}</div>
        {isEditable ? (
          <Textarea
            ref={editableRef}
            className={classnames(
              'schema-panel-summary__content',
              'schema-panel-summary__content--editable',
              'schema-panel-summary__content--collapsible',
              'tw:rounded-md tw:bg-background tw:text-xs tw:md:text-xs',
              {
                'schema-panel-summary__content--collapsed': !isContentExpanded,
              }
            )}
            value={currentText}
            onChange={e => {
              const newValue = e.target.value
              markLocalSummaryEdit(newValue)
              setCurrentText(newValue)
              setSummaryText(newValue)
            }}
            onFocus={() => {
              if (isContentOverflowing) {
                setIsContentExpanded(true)
              }
            }}
            rows={3}
          />
        ) : (
          <div
            className={classnames(
              'schema-panel-summary__content',
              'schema-panel-summary__content--collapsible',
              {
                'schema-panel-summary__content--collapsed': !isContentExpanded,
              }
            )}
            ref={contentRef}
          >
            {environmentCaption}
          </div>
        )}
        {renderExpandToggle()}
        {paragraph.type === 'paragraph' && (
          <div className="schema-panel-summary__empty-state-actions">
            <SchemaPanelAiButtons
              paragraphId={paragraph.id}
              paragraphText={paragraph.text}
              summary={currentText}
              disabled={!isEditable}
              onPrepareInsert={onPrepareInsert}
              onInsertText={onInsertText}
              onInsertChunk={onInsertChunk}
              sectionTitle={paragraph.sectionTitle}
            />
          </div>
        )}
      </div>
    )
  }

  // 流式输出渲染
  if (isStreaming) {
    return (
      <div className="schema-panel-summary">
        <div className="schema-panel-summary__header">{renderHeader()}</div>
        <div
          className={classnames(
            'schema-panel-summary__content',
            'schema-panel-summary__content--streaming',
            'schema-panel-summary__content--collapsible',
            {
              'schema-panel-summary__content--collapsed': !isContentExpanded,
            }
          )}
          ref={streamingRef}
        >
          {isEditable ? streamingDisplayText : environmentCaption}
        </div>
        {renderExpandToggle()}
        {renderActivityText()}
        {paragraph.type === 'paragraph' && (
          <div className="schema-panel-summary__empty-state-actions">
            <SchemaPanelAiButtons
              paragraphId={paragraph.id}
              paragraphText={paragraph.text}
              summary={currentText}
              disabled={true}
              onPrepareInsert={onPrepareInsert}
              onInsertText={onInsertText}
              onInsertChunk={onInsertChunk}
              sectionTitle={paragraph.sectionTitle}
            />
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="schema-panel-summary">
      <div className="schema-panel-summary__header">{renderHeader()}</div>
      {isEditable ? (
        <Textarea
          ref={editableRef}
          className={classnames(
            'schema-panel-summary__content',
            'schema-panel-summary__content--editable',
            'schema-panel-summary__content--collapsible',
            'tw:rounded-md tw:bg-background tw:text-xs tw:md:text-xs',
            {
              'schema-panel-summary__content--collapsed': !isContentExpanded,
            }
          )}
          value={currentText}
          onChange={e => {
            const newValue = e.target.value
            markLocalSummaryEdit(newValue)
            setCurrentText(newValue)
            setSummaryText(newValue)
          }}
          onFocus={() => {
            if (isContentOverflowing) {
              setIsContentExpanded(true)
            }
          }}
          rows={3}
        />
      ) : (
        <div
          className={classnames(
            'schema-panel-summary__content',
            'schema-panel-summary__content--collapsible',
            {
              'schema-panel-summary__content--collapsed': !isContentExpanded,
            }
          )}
          ref={contentRef}
        >
          {environmentCaption}
        </div>
      )}
      {renderExpandToggle()}
      {paragraph.type === 'paragraph' && (
        <div className="schema-panel-summary__empty-state-actions">
          <SchemaPanelAiButtons
            paragraphId={paragraph.id}
            paragraphText={paragraph.text}
            summary={currentText}
            disabled={!isEditable}
            onPrepareInsert={onPrepareInsert}
            onInsertText={onInsertText}
            onInsertChunk={onInsertChunk}
            sectionTitle={paragraph.sectionTitle}
          />
        </div>
      )}
    </div>
  )
}
