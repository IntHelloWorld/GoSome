import React, { useState } from 'react'
import type { ExtractedParagraph, SchemaSummary } from '../types/schema-summary'
import classnames from 'classnames'

const SUMMARY_FOLD_THRESHOLD = 200

interface SchemaPanelSummaryProps {
  paragraph: ExtractedParagraph
  summary?: SchemaSummary
  onGenerate: () => void
}

export const SchemaPanelSummary: React.FC<SchemaPanelSummaryProps> = ({
  paragraph,
  summary,
  onGenerate,
}) => {
  const [isExpanded, setIsExpanded] = useState(false)

  if (!summary) {
    // Temporary for testing: use paragraph text as placeholder summary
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
          {paragraph.type === 'environment' && paragraph.environmentType && (
            <span className="schema-panel-summary__environment-type">
              {paragraph.environmentType}
            </span>
          )}
          <span className="schema-panel-summary__status-indicator">✓</span>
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
        {paragraph.type === 'environment' && paragraph.environmentType && (
          <span className="schema-panel-summary__environment-type">
            {paragraph.environmentType}
          </span>
        )}
        <span className="schema-panel-summary__status-indicator">✓</span>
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
