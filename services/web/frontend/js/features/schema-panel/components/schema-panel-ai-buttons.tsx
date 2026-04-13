import React from 'react'
import OLButton from '@/shared/components/ol/ol-button'
import { useTranslation } from 'react-i18next'
import { useModalsContext } from '@/features/ide-react/context/modals-context'
import { useProjectBlocks } from '@/features/composer/context/project-blocks-context'

interface SchemaPanelAiButtonsProps {
  paragraphId: string
  paragraphText: string
  summary?: string
  disabled?: boolean
  onInsertText?: (text: string) => void
  onInsertChunk?: (chunk: string, isFirstChunk: boolean) => void
  sectionTitle?: string
  onBeforeAction?: () => void
}

export const SchemaPanelAiButtons: React.FC<SchemaPanelAiButtonsProps> = ({
  paragraphId,
  paragraphText,
  summary,
  disabled = false,
  onInsertText,
  onInsertChunk,
  sectionTitle,
  onBeforeAction,
}) => {
  const {
    getSummaryByParagraphId,
    generateSummary,
    generateDocument,
    retrySummary,
    cancelGeneration,
  } = useProjectBlocks()
  const { t } = useTranslation()
  const { showGenericConfirmModal } = useModalsContext()

  const existingSummary = getSummaryByParagraphId(paragraphId)
  const isGenerating = existingSummary?.status === 'generating'
  const hasError = !!existingSummary?.errorTarget
  const errorTarget = existingSummary?.errorTarget
  const hasParagraphText = paragraphText.trim().length > 0

  const preventBlurOnMouseDown = (
    event: React.MouseEvent<HTMLButtonElement>
  ) => {
    event.preventDefault()
  }

  const handleGenerateSummary = async () => {
    if (isGenerating || !hasParagraphText) return
    onBeforeAction?.()

    if (summary && summary.trim().length > 0) {
      showGenericConfirmModal({
        title: t('confirm'),
        message: t('schema_panel_overwrite_existing_content'),
        confirmLabel: 'Summarize',
        onConfirm: () =>
          generateSummary({
            paragraphId,
            text: paragraphText,
            language: 'en',
            sectionTitle,
            currentSummaryText: summary,
            force: true,
          }),
      })
      return
    }

    await generateSummary({
      paragraphId,
      text: paragraphText,
      language: 'en',
      sectionTitle,
      currentSummaryText: summary,
      force: true,
    })
  }

  const handleGenerateDocument = async () => {
    if (isGenerating || !summary) return
    onBeforeAction?.()
    const text = await generateDocument(paragraphId, summary, onInsertChunk)
    if (text && onInsertText && !onInsertChunk) {
      onInsertText(text)
    }
  }

  const handleRetry = async () => {
    try {
      onBeforeAction?.()
      if (errorTarget === 'document' && summary) {
        const text = await generateDocument(paragraphId, summary, onInsertChunk)
        if (text && onInsertText && !onInsertChunk) {
          onInsertText(text)
        }
      } else {
        if (summary && summary.trim().length > 0) {
          showGenericConfirmModal({
            title: t('confirm'),
            message: t('schema_panel_overwrite_existing_content'),
            confirmLabel: 'Retry Summarize',
            onConfirm: () => retrySummary(paragraphId, paragraphText, summary, true),
          })
          return
        }
        await retrySummary(paragraphId, paragraphText, summary, true)
      }
    } catch (error) {
      console.error('[SchemaPanelAiButtons] Retry failed:', error)
    }
  }

  // Always render the buttons with the same layout as empty state
  return (
    <div className="schema-panel-summary__ai-actions">
      <div className="schema-panel-summary__action-row schema-panel-summary__action-row--compact">
        {isGenerating ? (
          <OLButton
            variant="ghost"
            size="sm"
            leadingIcon="stop"
            className="schema-panel-summary__action-btn schema-panel-summary__ai-actions-single"
            onMouseDown={preventBlurOnMouseDown}
            onClick={() => cancelGeneration(paragraphId)}
          >
            Stop
          </OLButton>
        ) : (
          <>
            {hasError && errorTarget === 'summary' ? (
              <OLButton
                variant="danger"
                size="sm"
                className="schema-panel-summary__action-btn"
                onMouseDown={preventBlurOnMouseDown}
                onClick={handleRetry}
                disabled={disabled || !hasParagraphText}
              >
                Retry Summarize
              </OLButton>
            ) : (
              <OLButton
                variant="ghost"
                size="sm"
                leadingIcon="arrow_back"
                className="schema-panel-summary__action-btn"
                onMouseDown={preventBlurOnMouseDown}
                onClick={handleGenerateSummary}
                disabled={disabled || !hasParagraphText}
              >
                Summarize
              </OLButton>
            )}
            {hasError && errorTarget === 'document' ? (
              <OLButton
                variant="danger"
                size="sm"
                className="schema-panel-summary__action-btn"
                onMouseDown={preventBlurOnMouseDown}
                onClick={handleRetry}
                disabled={disabled}
              >
                Retry Generate
              </OLButton>
            ) : (
              <OLButton
                variant="ghost"
                size="sm"
                trailingIcon="arrow_forward"
                className="schema-panel-summary__action-btn schema-panel-summary__action-btn--primary"
                onMouseDown={preventBlurOnMouseDown}
                onClick={handleGenerateDocument}
                disabled={disabled || !summary}
              >
                Generate
              </OLButton>
            )}
          </>
        )}
      </div>
    </div>
  )
}
