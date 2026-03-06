import React from 'react'
import OLButton from '@/shared/components/ol/ol-button'
import { useSchemaSummaries } from '../context/schema-summaries-context'

interface SchemaPanelAiButtonsProps {
  paragraphId: string
  paragraphText: string
  summary?: string
  disabled?: boolean
  onInsertText?: (text: string) => void
  onInsertChunk?: (chunk: string, isFirstChunk: boolean) => void
  sectionTitle?: string
}

export const SchemaPanelAiButtons: React.FC<SchemaPanelAiButtonsProps> = ({
  paragraphId,
  paragraphText,
  summary,
  disabled = false,
  onInsertText,
  onInsertChunk,
  sectionTitle,
}) => {
  const { actions, state } = useSchemaSummaries()
  const [isConfirming, setIsConfirming] = React.useState(false)
  const [confirmAction, setConfirmAction] = React.useState<'summarize' | 'retry' | null>(null)

  const existingSummary = state.summaries[paragraphId]
  const isGenerating = existingSummary?.status === 'generating'
  const hasError = existingSummary?.status === 'error'
  const errorTarget = existingSummary?.errorTarget

  const handleGenerateSummary = async () => {
    if (isGenerating) return

    // Primary local check for freshest state
    if (summary && summary.trim().length > 0) {
      setConfirmAction('summarize')
      setIsConfirming(true)
      return
    }

    await actions.generateSummary(paragraphId, paragraphText, 'en', sectionTitle, summary, true)
  }

  const handleGenerateDocument = async () => {
    if (isGenerating || !summary) return
    const text = await actions.generateDocument(paragraphId, summary, onInsertChunk)
    if (text && onInsertText && !onInsertChunk) {
      onInsertText(text)
    }
  }

  const handleRetry = async () => {
    try {
      if (errorTarget === 'document' && summary) {
        const text = await actions.generateDocument(paragraphId, summary, onInsertChunk)
        if (text && onInsertText && !onInsertChunk) {
          onInsertText(text)
        }
      } else {
        // Primary local check for freshest state
        if (summary && summary.trim().length > 0) {
          setConfirmAction('retry')
          setIsConfirming(true)
          return
        }
        await actions.retry(paragraphId, paragraphText, summary, true)
      }
    } catch (error) {
      console.error('[SchemaPanelAiButtons] Retry failed:', error)
    }
  }

  // Always render the buttons with the same layout as empty state
  return (
    <div className="schema-panel-summary__empty-state-actions">
      {isConfirming ? (
        <div className="schema-panel-summary__confirmation">
          <span className="schema-panel-summary__confirmation-label">
            <span className="material-symbols">warning</span>
            Overwrite current content?
          </span>
          <div className="schema-panel-summary__confirmation-buttons">
            <OLButton
              variant="primary"
              size="sm"
              leadingIcon="check"
              onClick={async () => {
                const action = confirmAction
                setIsConfirming(false)
                setConfirmAction(null)
                if (action === 'summarize') {
                  await actions.generateSummary(paragraphId, paragraphText, 'en', sectionTitle, summary, true)
                } else if (action === 'retry') {
                  await actions.retry(paragraphId, paragraphText, summary, true)
                }
              }}
            >
              Confirm
            </OLButton>
            <OLButton
              variant="secondary"
              size="sm"
              leadingIcon="close"
              onClick={() => {
                setIsConfirming(false)
                setConfirmAction(null)
              }}
            >
              Cancel
            </OLButton>
          </div>
        </div>
      ) : isGenerating ? (
        <OLButton
          variant="secondary"
          size="sm"
          leadingIcon="close"
          onClick={() => actions.cancelGeneration(paragraphId)}
        >
          Cancel
        </OLButton>
      ) : (
        <>
          {hasError && errorTarget === 'summary' ? (
            <OLButton
              variant="danger-ghost"
              size="sm"
              onClick={handleRetry}
              disabled={disabled}
            >
              Retry Summarize
            </OLButton>
          ) : (
            <OLButton
              variant="secondary"
              size="sm"
              leadingIcon="arrow_back"
              onClick={handleGenerateSummary}
              disabled={disabled}
            >
              Summarize
            </OLButton>
          )}
          {hasError && errorTarget === 'document' ? (
            <OLButton
              variant="danger-ghost"
              size="sm"
              onClick={handleRetry}
              disabled={disabled}
            >
              Retry Generate
            </OLButton>
          ) : (
            <OLButton
              variant="primary"
              size="sm"
              trailingIcon="arrow_forward"
              onClick={handleGenerateDocument}
              disabled={disabled || !summary}
            >
              Generate
            </OLButton>
          )}
        </>
      )}
    </div>
  )
}
