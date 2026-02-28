import React from 'react'
import OLButton from '@/shared/components/ol/ol-button'
import { useSchemaSummaries } from '../context/schema-summaries-context'
import { useAiConfig } from '../hooks/use-ai-config'

interface SchemaPanelAiButtonsProps {
  paragraphId: string
  paragraphText: string
  summary?: string
  sectionTitle?: string
  disabled?: boolean
}

export const SchemaPanelAiButtons: React.FC<SchemaPanelAiButtonsProps> = ({
  paragraphId,
  paragraphText,
  summary,
  sectionTitle,
  disabled = false,
}) => {
  const { actions, state } = useSchemaSummaries()
  const { enabled: aiEnabled } = useAiConfig()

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
    await actions.retry(paragraphId)
  }

  if (!aiEnabled) {
    return null
  }

  return (
    <div className="schema-panel-ai-buttons">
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
          onClick={handleGenerateSummary}
          isLoading={isGenerating}
          disabled={disabled || isGenerating}
        >
          Generate Summary
        </OLButton>
      )}
      {summary && (
        <OLButton
          variant="primary"
          size="sm"
          onClick={handleGenerateDocument}
          isLoading={isGenerating}
          disabled={disabled || isGenerating || !summary}
        >
          Generate Document
        </OLButton>
      )}
    </div>
  )
}
