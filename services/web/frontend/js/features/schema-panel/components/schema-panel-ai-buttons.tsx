import React from 'react'
import OLButton from '@/shared/components/ol/ol-button'
import { useSchemaSummaries } from '../context/schema-summaries-context'

interface SchemaPanelAiButtonsProps {
  paragraphId: string
  paragraphText: string
  summary?: string
  disabled?: boolean
  onInsertText?: (text: string) => void
}

export const SchemaPanelAiButtons: React.FC<SchemaPanelAiButtonsProps> = ({
  paragraphId,
  paragraphText,
  summary,
  disabled = false,
  onInsertText,
}) => {
  const { actions, state } = useSchemaSummaries()

  const existingSummary = state.summaries[paragraphId]
  const isGenerating = existingSummary?.status === 'generating'
  const hasError = existingSummary?.status === 'error'
  const errorTarget = existingSummary?.errorTarget

  const handleGenerateSummary = async () => {
    if (isGenerating) return
    await actions.generateSummary(paragraphId, paragraphText, 'en', summary)
  }

  const handleGenerateDocument = async () => {
    if (isGenerating || !summary) return
    const text = await actions.generateDocument(paragraphId, summary)
    if (text && onInsertText) {
      onInsertText(text)
    }
  }

  const handleRetry = async () => {
    try {
      if (errorTarget === 'document' && summary) {
        const text = await actions.generateDocument(paragraphId, summary)
        if (text && onInsertText) {
          onInsertText(text)
        }
      } else {
        await actions.retry(paragraphId, paragraphText)
      }
    } catch (error) {
      console.error('[SchemaPanelAiButtons] Retry failed:', error)
    }
  }

  // Always render the buttons with the same layout as empty state
  return (
    <div className="schema-panel-summary__empty-state-actions">
      {hasError && errorTarget === 'summary' ? (
        <OLButton
          variant="danger-ghost"
          size="sm"
          onClick={handleRetry}
          disabled={disabled || isGenerating}
        >
          Retry Summarize
        </OLButton>
      ) : (
        <OLButton
          variant="secondary"
          size="sm"
          leadingIcon="arrow_back"
          onClick={handleGenerateSummary}
          isLoading={isGenerating && errorTarget !== 'document'} // specific to summary generation
          disabled={disabled || isGenerating}
        >
          Summarize
        </OLButton>
      )}
      {hasError && errorTarget === 'document' ? (
        <OLButton
          variant="danger-ghost"
          size="sm"
          onClick={handleRetry}
          disabled={disabled || isGenerating}
        >
          Retry Generate
        </OLButton>
      ) : (
        <OLButton
          variant="primary"
          size="sm"
          trailingIcon="arrow_forward"
          onClick={handleGenerateDocument}
          isLoading={isGenerating && existingSummary?.status === 'generating' && errorTarget === 'document'}
          disabled={disabled || isGenerating || !summary}
        >
          Generate
        </OLButton>
      )}
    </div>
  )
}
