import React from 'react'
import OLButton from '@/shared/components/ol/ol-button'
import { useSchemaSummaries } from '../context/schema-summaries-context'

interface SchemaPanelAiButtonsProps {
  paragraphId: string
  paragraphText: string
  summary?: string
  disabled?: boolean
}

export const SchemaPanelAiButtons: React.FC<SchemaPanelAiButtonsProps> = ({
  paragraphId,
  paragraphText,
  summary,
  disabled = false,
}) => {
  const { actions, state } = useSchemaSummaries()

  const existingSummary = state.summaries[paragraphId]
  const isGenerating = existingSummary?.status === 'generating'
  const hasError = existingSummary?.status === 'error'

  const handleGenerateSummary = async () => {
    if (isGenerating) return
    await actions.generateSummary(paragraphId, paragraphText, 'en')
  }

  const handleGenerateDocument = async () => {
    if (isGenerating || !summary) return
    await actions.generateDocument(paragraphId, summary)
  }

  const handleRetry = async () => {
    try {
      await actions.retry(paragraphId)
    } catch (error) {
      console.error('[SchemaPanelAiButtons] Retry failed:', error)
    }
  }

  // Always render the buttons with the same layout as empty state
  return (
    <div className="schema-panel-summary__empty-state-actions">
      {hasError ? (
        <OLButton
          variant="danger-ghost"
          size="sm"
          onClick={handleRetry}
          disabled={disabled || isGenerating}
        >
          Retry
        </OLButton>
      ) : (
        <OLButton
          variant="secondary"
          size="sm"
          leadingIcon="arrow_back"
          onClick={handleGenerateSummary}
          isLoading={isGenerating}
          disabled={disabled || isGenerating}
        >
          Summarize
        </OLButton>
      )}
      {summary && (
        <OLButton
          variant="primary"
          size="sm"
          trailingIcon="arrow_forward"
          onClick={handleGenerateDocument}
          isLoading={isGenerating}
          disabled={disabled || isGenerating}
        >
          Generation
        </OLButton>
      )}
    </div>
  )
}
