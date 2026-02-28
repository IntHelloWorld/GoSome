import React, { useState, useCallback, useRef } from 'react'
import type { ExtractedParagraph, SchemaSummary } from '../types/schema-summary'
import classnames from 'classnames'
import { getParagraphIcon } from '../utils/paragraph-icon'
import { calculateParagraphNumbering, formatParagraphNumber } from '../utils/paragraph-numbering'
import { useSchemaSummaries } from '../context/schema-summaries-context'
import { useSyncStatus } from '../hooks/use-sync-status'
import SchemaPanelStatusIcon from './schema-panel-status-icon'
import { SchemaPanelAiButtons } from './schema-panel-ai-buttons'
import OLButton from '@/shared/components/ol/ol-button'

const SUMMARY_FOLD_THRESHOLD = 200

interface SchemaPanelSummaryProps {
  paragraph: ExtractedParagraph
  summary?: SchemaSummary
  allParagraphs?: ExtractedParagraph[]
  onGenerate: () => void
  isLoading?: boolean
}

export const SchemaPanelSummary: React.FC<SchemaPanelSummaryProps> = ({
  paragraph,
  summary,
  allParagraphs,
  onGenerate,
  isLoading = false,
}) => {
  const [isExpanded, setIsExpanded] = useState(false)
  const [hasBeenEdited, setHasBeenEdited] = useState(false)
  const [summaryText, setSummaryText] = useState('')
  const contentRef = useRef<HTMLDivElement>(null)
  const { actions } = useSchemaSummaries()
  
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
    
    if (newContent && newContent !== currentContent) {
      setHasBeenEdited(true)
      if (summary) {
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
      {hasSummary && (
        <span className="schema-panel-summary__status-indicator">✓</span>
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
            sectionTitle={paragraph.sectionTitle}
            disabled={true}
          />
        )}
      </div>
    )
  }

  // Empty state for entries without summaries (paragraph type only)
  if (!summary) {
    // Environment entries don't show empty state - they show the raw text
    if (paragraph.type === 'environment') {
      const shouldFold = paragraph.text.length > SUMMARY_FOLD_THRESHOLD
      const displaySummary = isExpanded || !shouldFold ? paragraph.text : paragraph.text.slice(0, SUMMARY_FOLD_THRESHOLD) + '...'
      
      const handleToggleClick = () => {
        setIsExpanded(!isExpanded)
      }
      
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
            {displaySummary}
          </div>
          {shouldFold && (
            <button 
              className="schema-panel-summary__toggle"
              onClick={handleToggleClick}
            >
              {isExpanded ? 'Show less' : 'Show more'}
            </button>
          )}
        </div>
      )
    }
    
    // Paragraph entries without summary show empty state
    const shouldFold = paragraph.text.length > SUMMARY_FOLD_THRESHOLD && !isEditable
    const displaySummary = isExpanded || !shouldFold ? paragraph.text : paragraph.text.slice(0, SUMMARY_FOLD_THRESHOLD) + '...'
    
    const handleToggleClick = () => {
      setIsExpanded(!isExpanded)
    }
    
    const handleGenerateClick = () => {
      onGenerate()
    }
    
    return (
      <div className={classnames('schema-panel-summary', {
        'schema-panel-summary--environment': paragraph.type === 'environment',
      })}>
        <div className="schema-panel-summary__header">
          {renderHeader()}
        </div>
        <div className="schema-panel-summary__empty-state">
          <textarea
            className="schema-panel-summary__empty-state-textarea"
            placeholder="No Summary Yet"
            value={summaryText}
            onChange={(e) => setSummaryText(e.target.value)}
            disabled={!isEditable}
            rows={3}
          />
          <div className="schema-panel-ai-buttons">
            <OLButton
              variant="secondary"
              size="sm"
              onClick={() => actions.generateDocument(paragraph.id, summaryText)}
              disabled={!isEditable || !summaryText.trim()}
            >
              Generate from Summary
            </OLButton>
            <OLButton
              variant="primary"
              size="sm"
              onClick={() => actions.generateSummary(paragraph.id, paragraph.text, 'en')}
              disabled={!isEditable}
            >
              Generate from Paragraph
            </OLButton>
          </div>
        </div>
        {shouldFold && (
          <button 
            className="schema-panel-summary__toggle"
            onClick={handleToggleClick}
          >
            {isExpanded ? 'Show less' : 'Show more'}
          </button>
        )}
      </div>
    )
  }

  if (summary.status === 'generating') {
    return (
      <div className="schema-panel-summary schema-panel-summary--generating">
        <div className="schema-panel-summary__spinner" />
        <span className="schema-panel-summary__status">Generating summary...</span>
      </div>
    )
  }

  if (summary.status === 'error') {
    return (
      <div className="schema-panel-summary schema-panel-summary--error">
        <span className="schema-panel-summary__icon">⚠️</span>
        <span className="schema-panel-summary__status">Error generating summary</span>
      </div>
    )
  }

  const shouldFold = summary.summary.length > SUMMARY_FOLD_THRESHOLD
  const displaySummary = isExpanded || !shouldFold ? summary.summary : summary.summary.slice(0, SUMMARY_FOLD_THRESHOLD) + '...'

  const handleToggleClick = () => {
    setIsExpanded(!isExpanded)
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
        {displaySummary}
      </div>
      {paragraph.type === 'paragraph' && (
        <SchemaPanelAiButtons
          paragraphId={paragraph.id}
          paragraphText={paragraph.text}
          summary={summary.summary}
          sectionTitle={paragraph.sectionTitle}
          disabled={!isEditable}
        />
      )}
      {shouldFold && (
        <button 
          className="schema-panel-summary__toggle"
          onClick={handleToggleClick}
        >
          {isExpanded ? 'Show less' : 'Show more'}
        </button>
      )}
    </div>
  )
}
