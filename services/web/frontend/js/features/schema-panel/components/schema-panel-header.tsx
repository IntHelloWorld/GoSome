import React, { memo, useState, useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { PanelHeading } from '@/shared/components/panel-heading'
import { useAiConfig } from '../hooks/use-ai-config'
import RailPanelHeader from '@/features/ide-redesign/components/rail/rail-panel-header'
import { useIsNewEditorEnabled } from '@/features/ide-redesign/utils/new-editor-utils'
import { useModalsContext } from '@/features/ide-react/context/modals-context'
import OLButton from '@/shared/components/ol/ol-button'
import { OLToast } from '@/shared/components/ol/ol-toast'
import { OLToastContainer } from '@/shared/components/ol/ol-toast-container'
import useSchemaPanelLayout from '../hooks/use-schema-panel-layout'
import { useComposerInit } from '@/features/composer/hooks/use-composer-init'
import { useProjectBlocks } from '@/features/composer/context/project-blocks-context'
import { useEditorOpenDocContext } from '@/features/ide-react/context/editor-open-doc-context'
import {
  isRenderableParagraphBlock,
  toExtractedParagraph,
} from '../utils/project-block-views'

const SchemaPanelHeader: React.FC = () => {
  const { closeSchemaPanel } = useSchemaPanelLayout()
  const { currentDocumentId } = useEditorOpenDocContext()
  const { t } = useTranslation()
  const newEditor = useIsNewEditorEnabled()
  const { showGenericConfirmModal } = useModalsContext()
  const { enabled: aiEnabled } = useAiConfig()
  const { getBlocksByDoc, getSummaryByParagraphId, generateSummary } =
    useProjectBlocks()
  const [isGeneratingAll, setIsGeneratingAll] = useState(false)
  const [generatedCount, setGeneratedCount] = useState(0)
  const [isConfirming, setIsConfirming] = useState(false)
  const {
    hasAnyComposerFile,
    initializing,
    initialized,
    error: composerInitError,
    initializeComposer,
    clearInitialized,
    clearError,
  } = useComposerInit()

  const docId = currentDocumentId || 'default'
  const paragraphs = getBlocksByDoc(docId)
    .filter(isRenderableParagraphBlock)
    .map(toExtractedParagraph)

  const handleGenerateAllSummaries = useCallback(async (force = false) => {
    // Filter paragraphs that need summaries (not already generated or generating)
    const paragraphsToGenerate = paragraphs.filter(paragraph => {
      const summary = getSummaryByParagraphId(paragraph.id)
      return !summary || summary.status === 'error'
    })

    if (paragraphsToGenerate.length === 0) {
      return
    }

    // Check if any of these paragraphs have unsaved text in their summary boxes
    if (!force) {
      const hasExistingContent = paragraphsToGenerate.some(p => {
        const s = getSummaryByParagraphId(p.id)
        return s && s.summary && s.summary.trim().length > 0
      })

      if (hasExistingContent) {
        setIsConfirming(true)
        return
      }
    }

    setIsConfirming(false)
    setIsGeneratingAll(true)
    setGeneratedCount(0)

    try {
      for (let i = 0; i < paragraphsToGenerate.length; i++) {
        const paragraph = paragraphsToGenerate[i]
        await generateSummary({
          paragraphId: paragraph.id,
          text: paragraph.text,
          language: 'en',
          sectionTitle: paragraph.sectionTitle,
          force: true,
        })
        setGeneratedCount(i + 1)
      }
    } catch (error) {
      // Continue generating remaining summaries even if one fails
      console.error('Error generating summary:', error)
    } finally {
      setIsGeneratingAll(false)
      setGeneratedCount(0)
    }
  }, [paragraphs, getSummaryByParagraphId, generateSummary])

  // Count how many paragraphs need summaries
  const paragraphsNeedingSummaries = paragraphs.filter(paragraph => {
    const summary = getSummaryByParagraphId(paragraph.id)
    return !summary || summary.status === 'error'
  }).length

  // Don't show button if AI is not enabled or no paragraphs need summaries
  const showGenerateAllButton = aiEnabled && paragraphsNeedingSummaries > 0 && !newEditor
  const composerButtonLabel = hasAnyComposerFile
    ? t('schema_panel_reinitialize_composer')
    : t('schema_panel_initialize_composer')

  const handleComposerInitClick = useCallback(() => {
    if (!hasAnyComposerFile) {
      initializeComposer()
      return
    }

    showGenericConfirmModal({
      title: t('schema_panel_reinitialize_composer_confirm_title'),
      message: t('schema_panel_reinitialize_composer_confirm_message'),
      confirmLabel: t('schema_panel_reinitialize_composer_confirm_button'),
      primaryVariant: 'danger',
      onConfirm: initializeComposer,
    })
  }, [hasAnyComposerFile, initializeComposer, showGenericConfirmModal, t])

  return (
    <div className="schema-panel-header">
      {newEditor ? (
        <RailPanelHeader
          title={t('schema_panel')}
          actions={
            [
                <OLButton
                  key="composer-init"
                  variant={hasAnyComposerFile ? 'primary' : 'secondary'}
                  size="sm"
                  onClick={handleComposerInitClick}
                  isLoading={initializing}
                  disabled={initializing}
                >
                  {initializing
                    ? t('schema_panel_initializing_composer')
                    : composerButtonLabel}
                </OLButton>,
              ]
          }
        />
      ) : (
        <PanelHeading title={t('schema_panel')} handleClose={closeSchemaPanel}>
          {isConfirming ? (
            <div className="schema-panel-summary__confirmation schema-panel-header__confirmation">
              <span className="schema-panel-summary__confirmation-label">
                <span className="material-symbols">warning</span>
                Overwrite all?
              </span>
              <div className="schema-panel-summary__confirmation-buttons">
                <OLButton
                  variant="primary"
                  size="sm"
                  leadingIcon="check"
                  onClick={() => handleGenerateAllSummaries(true)}
                >
                  Yes
                </OLButton>
                <OLButton
                  variant="secondary"
                  size="sm"
                  leadingIcon="close"
                  onClick={() => setIsConfirming(false)}
                >
                  No
                </OLButton>
              </div>
            </div>
          ) : (
            <div className="d-flex gap-2">
              <OLButton
                variant="secondary"
                size="sm"
                onClick={handleComposerInitClick}
                isLoading={initializing}
                disabled={initializing}
              >
                {initializing
                  ? t('schema_panel_initializing_composer')
                  : composerButtonLabel}
              </OLButton>
              {showGenerateAllButton && (
                <OLButton
                  variant="primary"
                  size="sm"
                  onClick={() => handleGenerateAllSummaries(false)}
                  isLoading={isGeneratingAll}
                  disabled={isGeneratingAll}
                >
                  {isGeneratingAll
                    ? `Generating... (${generatedCount}/${paragraphsNeedingSummaries})`
                    : 'Generate All Summaries'}
                </OLButton>
              )}
            </div>
          )}
        </PanelHeading>
      )}

      <OLToastContainer className="mt-2">
        {initialized && (
          <OLToast
            type="success"
            content={t(
              hasAnyComposerFile
                ? 'schema_panel_composer_files_reinitialized'
                : 'schema_panel_composer_files_created'
            )}
            autoHide
            delay={1500}
            onDismiss={clearInitialized}
          />
        )}
        {composerInitError && (
          <OLToast
            type="error"
            content={composerInitError}
            autoHide
            delay={2500}
            onDismiss={clearError}
          />
        )}
      </OLToastContainer>
    </div>
  )
}

export default memo(SchemaPanelHeader)
