import React, { useState } from 'react'
import type { ExtractedParagraph, SchemaSummary } from '../types/schema-summary'
import classnames from 'classnames'
import { getParagraphIcon } from '../utils/paragraph-icon'
import { calculateParagraphNumbering, formatParagraphNumber } from '../utils/paragraph-numbering'

const SUMMARY_FOLD_THRESHOLD = 200

interface SchemaPanelSummaryProps {
  paragraph: ExtractedParagraph
  summary?: SchemaSummary
  allParagraphs?: ExtractedParagraph[]
  onGenerate: () => void
}

export const SchemaPanelSummary: React.FC<SchemaPanelSummaryProps> = ({
  paragraph,
  summary,
  allParagraphs,
  onGenerate,
}) => {
  const [isExpanded, setIsExpanded] = useState(false)

  const paragraphIcon = getParagraphIcon(paragraph)
  
  const numberingMap = allParagraphs ? calculateParagraphNumbering(allParagraphs) : new Map()
  const numbering = numberingMap.get(paragraph.id)
  const paragraphNumber = numbering ? formatParagraphNumber(numbering) : ''

  const hasSummary = summary && summary.status === 'completed'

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
    </>
  )

  if (!summary) {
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
        <div className="schema-panel-summary__content">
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
      <div className="schema-panel-summary__content">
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
