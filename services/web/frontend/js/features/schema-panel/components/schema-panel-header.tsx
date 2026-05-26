import React, { memo, useState, useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { PanelHeading } from '@/shared/components/panel-heading'
import { useAiConfig } from '../hooks/use-ai-config'
import RailPanelHeader from '@/features/ide-redesign/components/rail/rail-panel-header'
import { useIsNewEditorEnabled } from '@/features/ide-redesign/utils/new-editor-utils'
import OLButton from '@/shared/components/ol/ol-button'
import useSchemaPanelLayout from '../hooks/use-schema-panel-layout'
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
  const { enabled: aiEnabled } = useAiConfig()
  const { getBlocksByDoc, getSummaryByParagraphId, generateSummary } =
    useProjectBlocks()
  const [isGeneratingAll, setIsGeneratingAll] = useState(false)
  const [generatedCount, setGeneratedCount] = useState(0)
  const [isConfirming, setIsConfirming] = useState(false)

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

  return (
    <div className="schema-panel-header">
      {newEditor ? (
        <RailPanelHeader title={t('schema_panel')} />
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
    </div>
  )
}

export default memo(SchemaPanelHeader)
