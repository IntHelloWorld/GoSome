import React, { useState, useCallback, useRef, useEffect, useLayoutEffect } from 'react'
import { useTranslation } from 'react-i18next'
import type { ExtractedParagraph } from '../types/extracted-paragraph'
import classnames from 'classnames'
import { getParagraphIcon } from '../utils/paragraph-icon'
import { calculateParagraphNumbering, formatParagraphNumber } from '../utils/paragraph-numbering'
import { useProjectBlocks } from '@/features/composer/context/project-blocks-context'
import SchemaPanelStatusIcon from './schema-panel-status-icon'
import { SchemaPanelAiButtons } from './schema-panel-ai-buttons'
import { useModalsContext } from '@/features/ide-react/context/modals-context'
import MaterialIcon from '@/shared/components/material-icon'
import OLButton from '@/shared/components/ol/ol-button'
import type { SummaryView } from '../utils/project-block-views'

interface SchemaPanelSummaryProps {
  paragraph: ExtractedParagraph
  summary?: SummaryView
  allParagraphs?: ExtractedParagraph[]
  isLoading?: boolean
  onInsertText?: (text: string) => void
  onInsertChunk?: (chunk: string, isFirstChunk: boolean) => void
  onDeleteEntry?: () => void
}

export const SchemaPanelSummary: React.FC<SchemaPanelSummaryProps> = ({
  paragraph,
  summary,
  allParagraphs,
  isLoading = false,
  onInsertText,
  onInsertChunk,
  onDeleteEntry,
}) => {
  const COLLAPSED_MAX_LINES = 8
  const COLLAPSED_HEIGHT_EPSILON = 3
  const [summaryText, setSummaryText] = useState('')
  const [currentText, setCurrentText] = useState('')
  const [isContentExpanded, setIsContentExpanded] = useState(false)
  const [isContentOverflowing, setIsContentOverflowing] = useState(false)
  const contentRef = useRef<HTMLDivElement>(null)
  const editableRef = useRef<HTMLTextAreaElement>(null)
  const lastSavedContentRef = useRef<string>('')
  const suppressNextBlurSaveRef = useRef(false)
  const {
    getBlockByParagraphId,
    getSummaryByParagraphId,
    deleteSummary,
    retrySummary,
    saveParagraphSummary,
    setParagraphSyncStatus,
  } = useProjectBlocks()
  const { t } = useTranslation()
  const { showGenericConfirmModal } = useModalsContext()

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

  const numberingMap = allParagraphs ? calculateParagraphNumbering(allParagraphs) : new Map()
  const numbering = numberingMap.get(paragraph.id)
  const paragraphNumber = numbering ? formatParagraphNumber(numbering) : ''

  const isStreaming = summary?.status === 'generating' && typeof summary.streamingText === 'string'
  const hasParagraphText = paragraph.text.trim().length > 0
  const showEmptyState = !isStreaming && (!summary || (
    summary.syncStatus === 'empty' &&
    !summary.summary?.trim() &&
    summary.status !== 'error'
  ))

  // 流式输出时自动滚动到底部
  useEffect(() => {
    if (isStreaming && streamingRef.current) {
      streamingRef.current.scrollTop = streamingRef.current.scrollHeight
    }
  }, [isStreaming, summary?.streamingText])

  useEffect(() => {
    setIsContentExpanded(false)
    setIsContentOverflowing(false)
  }, [paragraph.id])

  // Text entries are always editable, environment entries are read-only
  const isEditable = paragraph.type === 'paragraph'
  const handleBlur = useCallback(async (content: string) => {
    if (!isEditable) return

    if (suppressNextBlurSaveRef.current) {
      suppressNextBlurSaveRef.current = false
      return
    }

    const newContent = content.trim()
    const currentContent = (summary?.summary ?? '').trim()

    if (newContent === currentContent) {
      return
    }

    if (newContent === '') {
      if (summary) {
        await deleteSummary(paragraph.id)
      }
      return
    }

    const block = getBlockByParagraphId(paragraph.id)
    if (!block) {
      return
    }

    await saveParagraphSummary(block.id, newContent)
  }, [summary, isEditable, deleteSummary, paragraph, getBlockByParagraphId, saveParagraphSummary])

  const handleStatusIconClick = useCallback(() => {
    if (canRetry) {
      retrySummary(paragraph.id, paragraph.text)
    }
  }, [canRetry, retrySummary, paragraph.id, paragraph.text])

  const saveEmptyStateSummary = useCallback(async (content: string) => {
    const currentSummary = getSummaryByParagraphId(paragraph.id) || summary
    const trimmedContent = content.trim()

    try {
      if (trimmedContent === '') {
        // Keep auto-created empty summaries visible so the user can come back and edit later.
        const shouldKeepEmptySummary =
          !!currentSummary &&
          currentSummary.syncStatus === 'empty' &&
          !currentSummary.summary?.trim()

        if (!shouldKeepEmptySummary && currentSummary) {
          await deleteSummary(paragraph.id)
        }
        lastSavedContentRef.current = ''
      } else {
        // Skip if content hasn't changed since last save
        if (trimmedContent === lastSavedContentRef.current) {
          return
        }

        // Create or update summary with content
        const block = getBlockByParagraphId(paragraph.id)
        if (!block) {
          return
        }
        await saveParagraphSummary(block.id, trimmedContent)
        lastSavedContentRef.current = trimmedContent
      }
    } catch (error) {
      console.error('[SchemaPanel] Failed to save summary:', error)
    }
  }, [getSummaryByParagraphId, summary, paragraph, deleteSummary, getBlockByParagraphId, saveParagraphSummary])

  const handleTextareaChange = useCallback((e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const newValue = e.target.value
    setSummaryText(newValue)
    if (contentRef.current) {
      contentRef.current.innerText = newValue
    }
  }, [])

  const handleTextareaBlur = useCallback((e: React.FocusEvent<HTMLTextAreaElement>) => {
    if (suppressNextBlurSaveRef.current) {
      suppressNextBlurSaveRef.current = false
      return
    }

    saveEmptyStateSummary(e.target.value)
  }, [saveEmptyStateSummary])

  const suppressNextBlurSave = useCallback(() => {
    suppressNextBlurSaveRef.current = true
  }, [])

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
    if (!summary) {
      lastSavedContentRef.current = ''
      setSummaryText('')
      setCurrentText('')
    } else if (summary.summary) {
      if (lastSavedContentRef.current === '') {
        lastSavedContentRef.current = summary.summary
      }
      if (currentText === '' || currentText === lastSavedContentRef.current) {
        setCurrentText(summary.summary)
      }
      setSummaryText(summary.summary)
    } else {
      setSummaryText('')
      setCurrentText('')
    }
  }, [summary])

  useEffect(() => {
    if (!summary || !contentRef.current) {
      return
    }

    if (document.activeElement === contentRef.current) {
      return
    }

    if (contentRef.current.innerText !== summary.summary) {
      contentRef.current.innerText = summary.summary
    }
  }, [summary])

  const syncEditableHeight = useCallback(() => {
    const textarea = editableRef.current
    if (!textarea) {
      return false
    }

    textarea.style.height = 'auto'

    const styles = window.getComputedStyle(textarea)
    const lineHeight = Number.parseFloat(styles.lineHeight) || 24
    const paddingTop = Number.parseFloat(styles.paddingTop) || 0
    const paddingBottom = Number.parseFloat(styles.paddingBottom) || 0
    const borderTop = Number.parseFloat(styles.borderTopWidth) || 0
    const borderBottom = Number.parseFloat(styles.borderBottomWidth) || 0
    const minHeight =
      lineHeight * 3 + paddingTop + paddingBottom + borderTop + borderBottom
    const collapsedMaxHeight =
      lineHeight * COLLAPSED_MAX_LINES +
      paddingTop +
      paddingBottom +
      borderTop +
      borderBottom -
      COLLAPSED_HEIGHT_EPSILON
    const fullHeight = Math.max(textarea.scrollHeight, minHeight)
    const nextHeight = isContentExpanded
      ? fullHeight
      : Math.min(fullHeight, collapsedMaxHeight)

    textarea.style.height = `${nextHeight}px`
    textarea.style.overflowY = isContentExpanded ? 'auto' : 'hidden'
    return fullHeight > collapsedMaxHeight + 1
  }, [COLLAPSED_HEIGHT_EPSILON, COLLAPSED_MAX_LINES, isContentExpanded])

  const measureStaticOverflow = useCallback(() => {
    const element = streamingRef.current ?? contentRef.current
    if (!element) {
      return false
    }

    return element.scrollHeight > element.clientHeight + 1
  }, [])

  useLayoutEffect(() => {
    const overflowing = syncEditableHeight() || measureStaticOverflow()
    setIsContentOverflowing(overflowing)
  }, [
    currentText,
    summaryText,
    summary?.summary,
    summary?.streamingText,
    isContentExpanded,
    isStreaming,
    showEmptyState,
    syncEditableHeight,
    measureStaticOverflow,
  ])

  const renderExpandToggle = () => {
    if (!isContentOverflowing) {
      return null
    }

    return (
      <div className="schema-panel-summary__expand-toggle">
        <OLButton
          variant="link"
          className="btn-inline-link"
          onClick={handleExpandToggle}
        >
          {isContentExpanded ? t('show_less') : t('show_more')}
        </OLButton>
      </div>
    )
  }

  const renderHeader = () => (
    <>
      <div className="schema-panel-summary__meta">
        <span className="schema-panel-summary__type-icon">
          <MaterialIcon type={paragraphIcon} />
        </span>
        {paragraph.sectionTitle && (
          <span className="schema-panel-summary__section-title" title={paragraph.sectionTitle}>
            {paragraph.sectionTitle}
          </span>
        )}
        {paragraphNumber && (
          <span className="schema-panel-summary__number">{paragraphNumber}</span>
        )}
      </div>
      <div className="schema-panel-summary__actions">
        <SchemaPanelStatusIcon
          status={displayStatus}
          size={14}
          className={canRetry ? 'schema-panel-summary__status-icon--clickable' : undefined}
          onClick={handleStatusIconClick}
          onStatusChange={(newStatus) => void setParagraphSyncStatus(paragraph.id, newStatus)}
          canChangeStatus={!!summary && !!summary.summary?.trim() && displayStatus !== 'generating' && displayStatus !== 'error' && syncStatus !== 'empty'}
          allowedStatuses={
            hasParagraphText
              ? undefined
              : ['synced', 'summary_unsynced']
          }
        />
        {paragraph.containsSectionCommand && (
          <span
            className="schema-panel-summary__section-warning"
            title={t('schema_panel_section_command_warning')}
          >
            <span className="material-symbols">warning</span>
          </span>
        )}
        {onDeleteEntry && (
          <button
            type="button"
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
            <span className="material-symbols">close</span>
          </button>
        )}
      </div>
    </>
  )

  if (isLoading) {
    return (
      <div className="schema-panel-summary">
        <div className="schema-panel-summary__header">
          {renderHeader()}
        </div>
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
            onBeforeAction={suppressNextBlurSave}
            onInsertText={onInsertText}
            onInsertChunk={onInsertChunk}
          />
        )}
      </div>
    )
  }

  if (showEmptyState) {
    if (paragraph.type === 'environment') {
      return (
        <div className={classnames('schema-panel-summary', {
          'schema-panel-summary--environment': paragraph.type === 'environment',
        })}>
          <div className="schema-panel-summary__header">
            {renderHeader()}
          </div>
          <div
            className="schema-panel-summary__content"
            ref={contentRef}
          >
            {paragraph.text}
          </div>
        </div>
      )
    }

    return (
      <div className={classnames('schema-panel-summary', {
        'schema-panel-summary--environment': paragraph.type === 'environment',
      })}>
        <div className="schema-panel-summary__header">
          {renderHeader()}
        </div>
        <textarea
          ref={editableRef}
          className={classnames(
            'schema-panel-summary__empty-state-textarea',
            'schema-panel-summary__content--collapsible',
            {
              'schema-panel-summary__content--collapsed': !isContentExpanded,
            }
          )}
          placeholder={t('schema_panel_edit_placeholder')}
          value={summaryText}
          onChange={(e) => {
            handleTextareaChange(e)
            setCurrentText(e.target.value)
          }}
          onBlur={handleTextareaBlur}
          onFocus={() => {
            if (isContentOverflowing) {
              setIsContentExpanded(true)
            }
          }}
          disabled={!isEditable}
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
              onBeforeAction={suppressNextBlurSave}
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
      <div className={classnames('schema-panel-summary', {
        'schema-panel-summary--environment': paragraph.type === 'environment',
      })}>
        <div className="schema-panel-summary__header">
          {renderHeader()}
        </div>
        {isEditable ? (
          <textarea
            ref={editableRef}
            className={classnames(
              'schema-panel-summary__content',
              'schema-panel-summary__content--editable',
              'schema-panel-summary__content--collapsible',
              {
                'schema-panel-summary__content--collapsed': !isContentExpanded,
              }
            )}
            value={currentText}
            onChange={e => setCurrentText(e.target.value)}
            onBlur={e => void handleBlur(e.target.value)}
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
            {summary.summary}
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
              onBeforeAction={suppressNextBlurSave}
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
        <div className="schema-panel-summary__header">
          {renderHeader()}
        </div>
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
          {summary.streamingText || ''}
        </div>
        {renderExpandToggle()}
        {paragraph.type === 'paragraph' && (
          <div className="schema-panel-summary__empty-state-actions">
            <SchemaPanelAiButtons
              paragraphId={paragraph.id}
              paragraphText={paragraph.text}
              summary={summary.streamingText || ''}
              disabled={true}
              onBeforeAction={suppressNextBlurSave}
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
    <div className={classnames('schema-panel-summary', {
      'schema-panel-summary--environment': paragraph.type === 'environment',
    })}>
      <div className="schema-panel-summary__header">
        {renderHeader()}
      </div>
      {isEditable ? (
        <textarea
          ref={editableRef}
          className={classnames(
            'schema-panel-summary__content',
            'schema-panel-summary__content--editable',
            'schema-panel-summary__content--collapsible',
            {
              'schema-panel-summary__content--collapsed': !isContentExpanded,
            }
          )}
          value={currentText}
          onChange={e => setCurrentText(e.target.value)}
          onBlur={e => void handleBlur(e.target.value)}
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
          {summary.summary}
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
            onBeforeAction={suppressNextBlurSave}
            onInsertText={onInsertText}
            onInsertChunk={onInsertChunk}
            sectionTitle={paragraph.sectionTitle}
          />
        </div>
      )}
    </div>
  )
}
