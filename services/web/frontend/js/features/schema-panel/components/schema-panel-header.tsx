import React, { memo, useState, useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { PanelHeading } from '@/shared/components/panel-heading'
import { EditorView } from '@codemirror/view'
import { useSchemaSummaries } from '../context/schema-summaries-context'
import { useAiConfig } from '../hooks/use-ai-config'
import RailPanelHeader from '@/features/ide-redesign/components/rail/rail-panel-header'
import { useIsNewEditorEnabled } from '@/features/ide-redesign/utils/new-editor-utils'
import OLButton from '@/shared/components/ol/ol-button'
import useSchemaPanelLayout from '../hooks/use-schema-panel-layout'

import type { DocExtraction } from '../hooks/use-project-extraction'
import { useEditorOpenDocContext } from '@/features/ide-react/context/editor-open-doc-context'

interface SchemaPanelHeaderProps {
  view: EditorView
  extractions: DocExtraction[]
}

const SchemaPanelHeader: React.FC<SchemaPanelHeaderProps> = ({ view, extractions }) => {
  const { closeSchemaPanel } = useSchemaPanelLayout()
  const { currentDocumentId } = useEditorOpenDocContext()
  const { t } = useTranslation()
  const newEditor = useIsNewEditorEnabled()
  const { enabled: aiEnabled } = useAiConfig()
  const { state, actions } = useSchemaSummaries()
  const [isGeneratingAll, setIsGeneratingAll] = useState(false)
  const [generatedCount, setGeneratedCount] = useState(0)
  const [isConfirming, setIsConfirming] = useState(false)

  const docId = currentDocumentId || 'default'
  const docData = extractions?.find(d => d.docId === docId)
  const paragraphs = docData?.paragraphs ?? []

  const handleGenerateAllSummaries = useCallback(async (force = false) => {
    // Filter paragraphs that need summaries (not already generated or generating)
    const paragraphsToGenerate = paragraphs.filter(paragraph => {
      const summary = state.summaries[paragraph.id]
      return !summary || summary.status === 'error'
    })

    if (paragraphsToGenerate.length === 0) {
      return
    }

    // Check if any of these paragraphs have unsaved text in their summary boxes
    if (!force) {
      const hasExistingContent = paragraphsToGenerate.some(p => {
        const s = state.summaries[p.id]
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
        await actions.generateSummary(paragraph.id, paragraph.text, 'en', paragraph.sectionTitle, undefined, true)
        setGeneratedCount(i + 1)
      }
    } catch (error) {
      // Continue generating remaining summaries even if one fails
      console.error('Error generating summary:', error)
    } finally {
      setIsGeneratingAll(false)
      setGeneratedCount(0)
    }
  }, [paragraphs, state.summaries, actions])

  // Count how many paragraphs need summaries
  const paragraphsNeedingSummaries = paragraphs.filter(paragraph => {
    const summary = state.summaries[paragraph.id]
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
            showGenerateAllButton && (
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
            )
          )}
        </PanelHeading>
      )}
    </div>
  )
}

export default memo(SchemaPanelHeader)
