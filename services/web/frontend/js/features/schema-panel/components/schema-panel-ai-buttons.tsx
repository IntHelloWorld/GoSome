import React, { useEffect, useState } from 'react'
import OLButton from '@/shared/components/ol/ol-button'
import { useTranslation } from 'react-i18next'
import { useModalsContext } from '@/features/ide-react/context/modals-context'
import { useProjectBlocks } from '@/features/composer/context/project-blocks-context'
import { useAgentSettings } from '@/features/agent/hooks/use-agent-settings'

type PendingAction = 'summary' | 'document' | 'retry-summary' | 'retry-document'

interface SchemaPanelAiButtonsProps {
  paragraphId: string
  paragraphText: string
  summary?: string
  disabled?: boolean
  onPrepareInsert: () => void
  onInsertText?: (text: string) => void
  onInsertChunk?: (chunk: string, isFirstChunk: boolean) => void
  sectionTitle?: string
}

export const SchemaPanelAiButtons: React.FC<SchemaPanelAiButtonsProps> = ({
  paragraphId,
  paragraphText,
  summary,
  disabled = false,
  onPrepareInsert,
  onInsertText,
  onInsertChunk,
  sectionTitle,
}) => {
  const {
    getSummaryByParagraphId,
    generateSummary,
    generateDocument,
    retrySummary,
    cancelGeneration,
  } = useProjectBlocks()
  const { summaryLanguage, bodyLanguage } = useAgentSettings()
  const { t } = useTranslation()
  const { showGenericConfirmModal } = useModalsContext()

  const existingSummary = getSummaryByParagraphId(paragraphId)
  const isGenerating = existingSummary?.status === 'generating'
  const hasError = !!existingSummary?.errorTarget
  const errorTarget = existingSummary?.errorTarget
  const hasParagraphText = paragraphText.trim().length > 0
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null)
  const isPending = pendingAction !== null
  const pendingTarget =
    pendingAction === 'document' || pendingAction === 'retry-document'
      ? 'document'
      : pendingAction
        ? 'summary'
        : undefined
  const activeGenerationTarget = isGenerating
    ? (existingSummary?.generationTarget ?? pendingTarget)
    : pendingTarget
  const isProcessing = isGenerating || isPending
  const isSummaryProcessing = activeGenerationTarget === 'summary'
  const isDocumentProcessing = activeGenerationTarget === 'document'

  useEffect(() => {
    if (!isGenerating) {
      setPendingAction(null)
    }
  }, [isGenerating])

  const preventBlurOnMouseDown = (
    event: React.MouseEvent<HTMLButtonElement>
  ) => {
    event.preventDefault()
  }

  const handleGenerateSummary = async () => {
    if (isGenerating || isPending || !hasParagraphText) return

    if (summary && summary.trim().length > 0) {
      showGenericConfirmModal({
        title: t('confirm'),
        message: t('schema_panel_overwrite_existing_content'),
        confirmLabel: t('schema_panel_summarize'),
        onConfirm: async () => {
          setPendingAction('summary')
          try {
            await generateSummary({
              paragraphId,
              text: paragraphText,
              language: summaryLanguage,
              sectionTitle,
              currentSummaryText: summary,
              force: true,
            })
          } finally {
            setPendingAction(null)
          }
        },
      })
      return
    }

    setPendingAction('summary')
    try {
      await generateSummary({
        paragraphId,
        text: paragraphText,
        language: summaryLanguage,
        sectionTitle,
        currentSummaryText: summary,
        force: true,
      })
    } finally {
      setPendingAction(null)
    }
  }

  const handleGenerateDocument = async () => {
    if (isGenerating || isPending || !summary) return
    setPendingAction('document')
    try {
      onPrepareInsert()
      const text = await generateDocument(
        paragraphId,
        summary,
        bodyLanguage,
        onInsertChunk,
        sectionTitle
      )
      if (text && onInsertText && !onInsertChunk) {
        onInsertText(text)
      }
    } finally {
      setPendingAction(null)
    }
  }

  const handleRetry = async () => {
    if (isGenerating || isPending) return

    try {
      if (errorTarget === 'document' && summary) {
        setPendingAction('retry-document')
        onPrepareInsert()
        const text = await generateDocument(
          paragraphId,
          summary,
          bodyLanguage,
          onInsertChunk,
          sectionTitle
        )
        if (text && onInsertText && !onInsertChunk) {
          onInsertText(text)
        }
      } else {
        if (summary && summary.trim().length > 0) {
          showGenericConfirmModal({
            title: t('confirm'),
            message: t('schema_panel_overwrite_existing_content'),
            confirmLabel: t('schema_panel_retry_summarize'),
            onConfirm: async () => {
              setPendingAction('retry-summary')
              try {
                await retrySummary(
                  paragraphId,
                  paragraphText,
                  summaryLanguage,
                  bodyLanguage,
                  summary,
                  true,
                  onInsertChunk,
                  sectionTitle
                )
              } finally {
                setPendingAction(null)
              }
            },
          })
          return
        }
        setPendingAction('retry-summary')
        await retrySummary(
          paragraphId,
          paragraphText,
          summaryLanguage,
          bodyLanguage,
          summary,
          true,
          onInsertChunk,
          sectionTitle
        )
      }
    } catch (error) {
      console.error('[SchemaPanelAiButtons] Retry failed:', error)
    } finally {
      setPendingAction(null)
    }
  }

  // Always render the buttons with the same layout as empty state
  return (
    <div className="schema-panel-summary__ai-actions">
      <div className="schema-panel-summary__action-row schema-panel-summary__action-row--compact">
        {isSummaryProcessing ? (
          <OLButton
            variant="ghost"
            size="sm"
            leadingIcon="stop"
            className="schema-panel-summary__action-btn tw:h-7 tw:min-h-7 tw:border-border tw:bg-background tw:px-2 tw:text-[11px] tw:font-medium"
            onMouseDown={preventBlurOnMouseDown}
            onClick={() => cancelGeneration(paragraphId)}
          >
            {t('stop')}
          </OLButton>
        ) : hasError && errorTarget === 'summary' ? (
          <OLButton
            variant="danger"
            size="sm"
            className="schema-panel-summary__action-btn tw:h-7 tw:min-h-7 tw:px-2 tw:text-[11px] tw:font-medium"
            onMouseDown={preventBlurOnMouseDown}
            onClick={handleRetry}
            disabled={disabled || isProcessing || !hasParagraphText}
          >
            {t('schema_panel_retry_summarize')}
          </OLButton>
        ) : (
          <OLButton
            variant="ghost"
            size="sm"
            leadingIcon="arrow_back"
            className="schema-panel-summary__action-btn tw:h-7 tw:min-h-7 tw:border-border tw:bg-background tw:px-2 tw:text-[11px] tw:font-medium"
            onMouseDown={preventBlurOnMouseDown}
            onClick={handleGenerateSummary}
            disabled={disabled || isProcessing || !hasParagraphText}
          >
            {t('schema_panel_summarize')}
          </OLButton>
        )}
        {isDocumentProcessing ? (
          <OLButton
            variant="ghost"
            size="sm"
            leadingIcon="stop"
            className="schema-panel-summary__action-btn schema-panel-summary__action-btn--primary tw:h-7 tw:min-h-7 tw:bg-primary tw:px-2 tw:text-[11px] tw:font-medium tw:text-primary-foreground tw:hover:bg-primary-hover"
            onMouseDown={preventBlurOnMouseDown}
            onClick={() => cancelGeneration(paragraphId)}
          >
            {t('stop')}
          </OLButton>
        ) : hasError && errorTarget === 'document' ? (
          <OLButton
            variant="danger"
            size="sm"
            className="schema-panel-summary__action-btn tw:h-7 tw:min-h-7 tw:px-2 tw:text-[11px] tw:font-medium"
            onMouseDown={preventBlurOnMouseDown}
            onClick={handleRetry}
            disabled={disabled || isProcessing}
          >
            {t('schema_panel_retry_generate')}
          </OLButton>
        ) : (
          <OLButton
            variant="ghost"
            size="sm"
            trailingIcon="arrow_forward"
            className="schema-panel-summary__action-btn schema-panel-summary__action-btn--primary tw:h-7 tw:min-h-7 tw:bg-primary tw:px-2 tw:text-[11px] tw:font-medium tw:text-primary-foreground tw:hover:bg-primary-hover"
            onMouseDown={preventBlurOnMouseDown}
            onClick={handleGenerateDocument}
            disabled={disabled || isProcessing || !summary}
          >
            {t('generate')}
          </OLButton>
        )}
      </div>
    </div>
  )
}
