import React, { useState, useCallback, useRef, useEffect } from 'react'
import type { ExtractedParagraph, SchemaSummary } from '../types/schema-summary'
import classnames from 'classnames'
import { getParagraphIcon } from '../utils/paragraph-icon'
import { calculateParagraphNumbering, formatParagraphNumber } from '../utils/paragraph-numbering'
import { useSchemaSummaries } from '../context/schema-summaries-context'
import { useSyncStatus } from '../hooks/use-sync-status'
import SchemaPanelStatusIcon from './schema-panel-status-icon'
import { SchemaPanelAiButtons } from './schema-panel-ai-buttons'
import OLButton from '@/shared/components/ol/ol-button'

interface SchemaPanelSummaryProps {
  paragraph: ExtractedParagraph
  summary?: SchemaSummary
  allParagraphs?: ExtractedParagraph[]
  onGenerate: () => void
  isLoading?: boolean
  onInsertText?: (text: string) => void
}

export const SchemaPanelSummary: React.FC<SchemaPanelSummaryProps> = ({
  paragraph,
  summary,
  allParagraphs,
  onGenerate,
  isLoading = false,
  onInsertText,
}) => {
  const [summaryText, setSummaryText] = useState('')
  const contentRef = useRef<HTMLDivElement>(null)
  const lastSavedContentRef = useRef<string>('')
  const { actions, state } = useSchemaSummaries()

  const { status: syncStatus } = useSyncStatus(paragraph, summary)

  const paragraphIcon = getParagraphIcon(paragraph)

  const numberingMap = allParagraphs ? calculateParagraphNumbering(allParagraphs) : new Map()
  const numbering = numberingMap.get(paragraph.id)
  const paragraphNumber = numbering ? formatParagraphNumber(numbering) : ''

  const hasSummary = summary && summary.status === 'completed'

  // Text entries are always editable, environment entries are read-only
  const isEditable = paragraph.type === 'paragraph'
  const handleBlur = useCallback(() => {
    if (!contentRef.current || !isEditable) return

    const newContent = contentRef.current.innerText.trim()
    const currentContent = summary?.summary || paragraph.text

    if (newContent !== currentContent) {
      if (newContent === '') {
        // Delete summary when content is empty
        if (summary) {
          actions.deleteSummary(paragraph.id)
        }
      } else if (summary) {
        actions.updateSummary(summary.paragraphId, newContent)
      } else {
        // Create a new summary for this paragraph
        actions.createSummary({
          paragraphId: paragraph.id,
          summary: newContent,
          sectionTitle: paragraph.sectionTitle,
          sectionLevel: paragraph.sectionLevel,
          from: paragraph.from,
          to: paragraph.to,
        })
      }
    }
  }, [summary, isEditable, actions, paragraph])

  const handleStatusIconClick = useCallback(() => {
    if (syncStatus === 'error') {
      actions.retry(paragraph.id)
    }
  }, [syncStatus, actions, paragraph.id])

  const saveEmptyStateSummary = useCallback(async (content: string) => {
    const currentSummary = state.summaries[paragraph.id] || summary
    const trimmedContent = content.trim()

    try {
      if (trimmedContent === '') {
        // Delete summary when content is empty
        if (currentSummary) {
          await actions.deleteSummary(paragraph.id)
        }
        lastSavedContentRef.current = ''
      } else {
        // Skip if content hasn't changed since last save
        if (trimmedContent === lastSavedContentRef.current) {
          return
        }

        // Create or update summary with content
        if (currentSummary) {
          await actions.updateSummary(
            currentSummary.paragraphId,
            trimmedContent,
            paragraph.sectionTitle,
            paragraph.sectionLevel,
            paragraph.from,
            paragraph.to
          )
        } else {
          await actions.createSummary({
            paragraphId: paragraph.id,
            summary: trimmedContent,
            sectionTitle: paragraph.sectionTitle,
            sectionLevel: paragraph.sectionLevel,
            from: paragraph.from,
            to: paragraph.to,
          })
        }
        lastSavedContentRef.current = trimmedContent
      }
    } catch (error) {
      console.error('[SchemaPanel] Failed to save summary:', error)
    }
    // Note: Don't reset summaryText here to preserve user's input and formatting
    // Note: Don't call setHasBeenEdited here to avoid re-render and focus loss
  }, [state.summaries, summary, paragraph, actions])

  const handleTextareaChange = useCallback((e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const newValue = e.target.value
    setSummaryText(newValue)
    // Don't save on change - only save on blur to avoid focus loss
  }, [])

  const handleTextareaBlur = useCallback((e: React.FocusEvent<HTMLTextAreaElement>) => {
    // Save on blur
    saveEmptyStateSummary(e.target.value)
  }, [saveEmptyStateSummary])

  useEffect(() => {
    // Only reset summaryText when summary is deleted
    if (!summary) {
      lastSavedContentRef.current = ''
      setSummaryText('')
    } else if (lastSavedContentRef.current === '' && summary.summary) {
      lastSavedContentRef.current = summary.summary
    }
  }, [summary])

  const renderHeader = () => (
    <>
      <span className="schema-panel-summary__type-icon">{paragraphIcon}</span>
      {paragraph.sectionTitle && (
        <span className="schema-panel-summary__section-title" title={paragraph.sectionTitle}>
          {paragraph.sectionTitle}
        </span>
      )}
      {paragraphNumber && (
        <span className="schema-panel-summary__number">{paragraphNumber}</span>
      )}
      <SchemaPanelStatusIcon
        status={syncStatus}
        size={14}
        className={syncStatus === 'error' ? 'schema-panel-summary__status-icon--clickable' : undefined}
        onClick={handleStatusIconClick}
      />
    </>
  )


  // Loading state - show skeleton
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
            onInsertText={onInsertText}
          />
        )}
      </div>
    )
  }

  // Empty state for entries without summaries (paragraph type only)
  if (!summary) {
    // Environment entries don't show empty state - they show the raw text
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

    // Paragraph entries without summary show empty state
    return (
      <div className={classnames('schema-panel-summary', {
        'schema-panel-summary--environment': paragraph.type === 'environment',
      })}>
        <div className="schema-panel-summary__header">
          {renderHeader()}
        </div>
        <textarea
          ref={null}
          className="schema-panel-summary__empty-state-textarea"
          placeholder="Edit writing schema here..."
          value={summaryText}
          onChange={handleTextareaChange}
          onBlur={handleTextareaBlur}
          disabled={!isEditable}
          rows={3}
        />
        <div className="schema-panel-summary__empty-state-actions">
          <OLButton
            variant="secondary"
            size="sm"
            leadingIcon="arrow_back"
            onClick={() => actions.generateSummary(paragraph.id, paragraph.text, 'en', summaryText)}
            disabled={!isEditable}
          >
            Summarize
          </OLButton>
          <OLButton
            variant="primary"
            size="sm"
            trailingIcon="arrow_forward"
            onClick={async () => {
              const text = await actions.generateDocument(paragraph.id, summaryText)
              if (text && onInsertText) {
                onInsertText(text)
              }
            }}
            disabled={!isEditable || !summaryText.trim()}
          >
            Generate
          </OLButton>
        </div>
      </div>
    )
  }

  if (summary.status === 'generating') {
    return (
      <div className="schema-panel-summary schema-panel-summary--generating">
        <div className="schema-panel-summary__spinner" />
        <span className="schema-panel-summary__status">
          {summary.errorTarget === 'document' ? 'Generating article...' : 'Generating summary...'}
        </span>
      </div>
    )
  }

  if (summary.status === 'error') {
    return (
      <div className={classnames('schema-panel-summary', {
        'schema-panel-summary--environment': paragraph.type === 'environment',
        'schema-panel-summary--has-error': true,
      })}>
        <div className="schema-panel-summary__header">
          {renderHeader()}
        </div>
        <div className="schema-panel-summary__error-message">
          <span className="schema-panel-summary__icon">⚠️</span>
          <span className="schema-panel-summary__status">
            {summary.errorTarget === 'document' ? 'Error generating document content. Please try again.' : 'Error generating AI summary. Please try again.'}
          </span>
        </div>
        <div
          className={classnames('schema-panel-summary__content', {
            'schema-panel-summary__content--editable': isEditable,
          })}
          ref={contentRef}
          contentEditable={isEditable}
          onBlur={isEditable ? handleBlur : undefined}
        >
          {summary.summary}
        </div>
        {paragraph.type === 'paragraph' && (
          <div className="schema-panel-summary__empty-state-actions">
            <SchemaPanelAiButtons
              paragraphId={paragraph.id}
              paragraphText={paragraph.text}
              summary={summary.summary}
              disabled={!isEditable}
              onInsertText={onInsertText}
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
      <div
        className={classnames('schema-panel-summary__content', {
          'schema-panel-summary__content--editable': isEditable,
        })}
        ref={contentRef}
        contentEditable={isEditable}
        onBlur={isEditable ? handleBlur : undefined}
      >
        {summary.summary}
      </div>
      {paragraph.type === 'paragraph' && (
        <div className="schema-panel-summary__empty-state-actions">
          <SchemaPanelAiButtons
            paragraphId={paragraph.id}
            paragraphText={paragraph.text}
            summary={summary.summary}
            disabled={!isEditable}
            onInsertText={onInsertText}
          />
        </div>
      )}
    </div>
  )
}
