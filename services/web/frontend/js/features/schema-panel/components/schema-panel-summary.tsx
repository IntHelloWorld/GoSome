import React, { useState, useCallback, useRef, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import type { ExtractedParagraph, SchemaSummary } from '../types/schema-summary'
import classnames from 'classnames'
import { getParagraphIcon } from '../utils/paragraph-icon'
import { calculateParagraphNumbering, formatParagraphNumber } from '../utils/paragraph-numbering'
import { useSchemaSummaries } from '../context/schema-summaries-context'
import { useSyncStatus } from '../hooks/use-sync-status'
import SchemaPanelStatusIcon from './schema-panel-status-icon'
import { SchemaPanelAiButtons } from './schema-panel-ai-buttons'
import OLButton from '@/shared/components/ol/ol-button'

interface SchemaPanelSummaryProps {
  paragraph: ExtractedParagraph
  summary?: SchemaSummary
  allParagraphs?: ExtractedParagraph[]
  onGenerate: () => void
  isLoading?: boolean
  onInsertText?: (text: string) => void
  onInsertChunk?: (chunk: string, isFirstChunk: boolean) => void
  onDeleteEntry?: () => void
  isHovered?: boolean
}

export const SchemaPanelSummary: React.FC<SchemaPanelSummaryProps> = ({
  paragraph,
  summary,
  allParagraphs,
  onGenerate,
  isLoading = false,
  onInsertText,
  onInsertChunk,
  onDeleteEntry,
  isHovered = false,
}) => {
  const [summaryText, setSummaryText] = useState('')
  const [currentText, setCurrentText] = useState('')
  const [isConfirming, setIsConfirming] = useState(false)
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false)
  const contentRef = useRef<HTMLDivElement>(null)
  const lastSavedContentRef = useRef<string>('')
  const { actions, state } = useSchemaSummaries()
  const { t } = useTranslation()

  const { status: syncStatus } = useSyncStatus(paragraph, summary)

  const paragraphIcon = getParagraphIcon(paragraph)

  const numberingMap = allParagraphs ? calculateParagraphNumbering(allParagraphs) : new Map()
  const numbering = numberingMap.get(paragraph.id)
  const paragraphNumber = numbering ? formatParagraphNumber(numbering) : ''

  const hasSummary = summary && summary.status === 'completed'

  // Text entries are always editable, environment entries are read-only
  const isEditable = paragraph.type === 'paragraph'
  const handleBlur = useCallback(() => {
    if (!contentRef.current || !isEditable) return

    const newContent = contentRef.current.innerText.trim()
    const currentContent = summary?.summary || paragraph.text

    if (newContent !== currentContent) {
      if (newContent === '') {
        // Delete summary when content is empty
        if (summary) {
          actions.deleteSummary(paragraph.id)
        }
      } else if (summary) {
        actions.updateSummary(summary.paragraphId, newContent)
      } else {
        // Create a new summary for this paragraph
        actions.createSummary({
          paragraphId: paragraph.id,
          summary: newContent,
          sectionTitle: paragraph.sectionTitle,
          sectionLevel: paragraph.sectionLevel,
          from: paragraph.from,
          to: paragraph.to,
        })
      }
    }
  }, [summary, isEditable, actions, paragraph])

  const handleStatusIconClick = useCallback(() => {
    if (syncStatus === 'error') {
      actions.retry(paragraph.id)
    }
  }, [syncStatus, actions, paragraph.id])

  const saveEmptyStateSummary = useCallback(async (content: string) => {
    const currentSummary = state.summaries[paragraph.id] || summary
    const trimmedContent = content.trim()

    try {
      if (trimmedContent === '') {
        // Delete summary when content is empty
        if (currentSummary) {
          await actions.deleteSummary(paragraph.id)
        }
        lastSavedContentRef.current = ''
      } else {
        // Skip if content hasn't changed since last save
        if (trimmedContent === lastSavedContentRef.current) {
          return
        }

        // Create or update summary with content
        if (currentSummary) {
          await actions.updateSummary(
            currentSummary.paragraphId,
            trimmedContent,
            paragraph.sectionTitle,
            paragraph.sectionLevel,
            paragraph.from,
            paragraph.to
          )
        } else {
          await actions.createSummary({
            paragraphId: paragraph.id,
            summary: trimmedContent,
            sectionTitle: paragraph.sectionTitle,
            sectionLevel: paragraph.sectionLevel,
            from: paragraph.from,
            to: paragraph.to,
          })
        }
        lastSavedContentRef.current = trimmedContent
      }
    } catch (error) {
      console.error('[SchemaPanel] Failed to save summary:', error)
    }
  }, [state.summaries, summary, paragraph, actions])

  const handleTextareaChange = useCallback((e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const newValue = e.target.value
    setSummaryText(newValue)
    if (contentRef.current) {
      contentRef.current.innerText = newValue
    }
  }, [])

  const handleTextareaBlur = useCallback((e: React.FocusEvent<HTMLTextAreaElement>) => {
    saveEmptyStateSummary(e.target.value)
  }, [saveEmptyStateSummary])

  useEffect(() => {
    if (!summary) {
      lastSavedContentRef.current = ''
      setSummaryText('')
      setCurrentText('')
    } else if (summary.summary) {
      if (lastSavedContentRef.current === '') {
        lastSavedContentRef.current = summary.summary
      }
      if (currentText === '' || currentText === lastSavedContentRef.current) {
        setCurrentText(summary.summary)
      }
    }
  }, [summary])

  const renderHeader = () => {
    if (isConfirmingDelete) {
      return (
        <div className="schema-panel-summary__delete-confirm">
          <span className="schema-panel-summary__delete-confirm-label">
            <span className="material-symbols">warning</span>
            {t('schema_panel_confirm_delete_paragraph')}
          </span>
          <div className="schema-panel-summary__delete-confirm-buttons">
            <OLButton
              variant="danger"
              size="sm"
              onClick={() => {
                setIsConfirmingDelete(false)
                onDeleteEntry?.()
              }}
            >
              {t('delete')}
            </OLButton>
            <OLButton
              variant="secondary"
              size="sm"
              onClick={() => setIsConfirmingDelete(false)}
            >
              {t('cancel')}
            </OLButton>
          </div>
        </div>
      )
    }

    return (
      <>
        <span className="schema-panel-summary__type-icon">{paragraphIcon}</span>
        {paragraph.sectionTitle && (
          <span className="schema-panel-summary__section-title" title={paragraph.sectionTitle}>
            {paragraph.sectionTitle}
          </span>
        )}
        {paragraphNumber && (
          <span className="schema-panel-summary__number">{paragraphNumber}</span>
        )}
        <SchemaPanelStatusIcon
          status={syncStatus}
          size={14}
          className={syncStatus === 'error' ? 'schema-panel-summary__status-icon--clickable' : undefined}
          onClick={handleStatusIconClick}
          onStatusChange={(newStatus) => actions.setSyncStatusOverride(paragraph.id, newStatus)}
          canChangeStatus={!!summary && !!summary.summary?.trim() && syncStatus !== 'generating' && syncStatus !== 'error' && syncStatus !== 'empty'}
        />
        {paragraph.containsSectionCommand && (
          <span
            className="schema-panel-summary__section-warning"
            title={t('schema_panel_section_command_warning')}
          >
            <span className="material-symbols">warning</span>
          </span>
        )}
        {onDeleteEntry && (
          <button
            className="schema-panel-summary__delete-btn"
            title={t('schema_panel_delete_paragraph')}
            onClick={(e) => {
              e.stopPropagation()
              setIsConfirmingDelete(true)
            }}
          >
            <span className="material-symbols">close</span>
          </button>
        )}
      </>
    )
  }

  if (isLoading) {
    return (
      <div className="schema-panel-summary">
        <div className="schema-panel-summary__header">
          {renderHeader()}
        </div>
        <div className="schema-panel-summary__skeleton">
          <div className="schema-panel-summary__skeleton__line" />
          <div className="schema-panel-summary__skeleton__line" />
          <div className="schema-panel-summary__skeleton__line" />
          <div className="schema-panel-summary__skeleton__line" />
        </div>
        {paragraph.type === 'paragraph' && (
          <SchemaPanelAiButtons
            paragraphId={paragraph.id}
            paragraphText={paragraph.text}
            summary={undefined}
            disabled={true}
            onInsertText={onInsertText}
            onInsertChunk={onInsertChunk}
          />
        )}
      </div>
    )
  }

  if (!summary) {
    if (paragraph.type === 'environment') {
      return (
        <div className={classnames('schema-panel-summary', {
          'schema-panel-summary--environment': paragraph.type === 'environment',
        })}>
          <div className="schema-panel-summary__header">
            {renderHeader()}
          </div>
          <div
            className="schema-panel-summary__content"
            ref={contentRef}
          >
            {paragraph.text}
          </div>
        </div>
      )
    }

    return (
      <div className={classnames('schema-panel-summary', {
        'schema-panel-summary--environment': paragraph.type === 'environment',
      })}>
        <div className="schema-panel-summary__header">
          {renderHeader()}
        </div>
        <textarea
          ref={null}
          className="schema-panel-summary__empty-state-textarea"
          placeholder={t('schema_panel_edit_placeholder')}
          value={summaryText}
          onChange={(e) => {
            handleTextareaChange(e)
            setCurrentText(e.target.value)
          }}
          onBlur={handleTextareaBlur}
          disabled={!isEditable}
          rows={3}
        />
        <div className="schema-panel-summary__empty-state-actions">
          {isConfirming ? (
            <div className="schema-panel-summary__confirmation">
              <span className="schema-panel-summary__confirmation-label">
                <span className="material-symbols">warning</span>
                {t('schema_panel_overwrite_existing_content')}
              </span>
              <div className="schema-panel-summary__confirmation-buttons">
                <OLButton
                  variant="primary"
                  size="sm"
                  leadingIcon="check"
                  onClick={() => {
                    setIsConfirming(false)
                    actions.generateSummary(paragraph.id, paragraph.text || '', 'en', paragraph.sectionTitle, currentText, true)
                  }}
                >
                  {t('confirm')}
                </OLButton>
                <OLButton
                  variant="secondary"
                  size="sm"
                  leadingIcon="close"
                  onClick={() => {
                    setIsConfirming(false)
                  }}
                >
                  {t('cancel')}
                </OLButton>
              </div>
            </div>
          ) : (
            <>
              <OLButton
                variant="secondary"
                size="sm"
                leadingIcon="arrow_back"
                onClick={() => {
                  if (currentText && currentText.trim().length > 0) {
                    setIsConfirming(true)
                  } else {
                    actions.generateSummary(paragraph.id, paragraph.text || '', 'en', paragraph.sectionTitle, currentText, true)
                  }
                }}
                isLoading={state.summaries[paragraph.id]?.status === 'generating' && state.summaries[paragraph.id]?.errorTarget !== 'document'}
                disabled={!isEditable || state.summaries[paragraph.id]?.status === 'generating'}
              >
                {t('schema_panel_summarize')}
              </OLButton>
              <OLButton
                variant="primary"
                size="sm"
                trailingIcon="arrow_forward"
                onClick={async () => {
                  const text = await actions.generateDocument(paragraph.id, currentText, onInsertChunk)
                  if (text && onInsertText && !onInsertChunk) {
                    onInsertText(text)
                  }
                }}
                isLoading={state.summaries[paragraph.id]?.status === 'generating' && state.summaries[paragraph.id]?.errorTarget === 'document'}
                disabled={!isEditable || !currentText.trim() || state.summaries[paragraph.id]?.status === 'generating'}
              >
                {t('generate')}
              </OLButton>
            </>
          )}
        </div>
      </div>
    )
  }

  if (summary.status === 'generating') {
    return (
      <div className={classnames('schema-panel-summary', {
        'schema-panel-summary--environment': paragraph.type === 'environment',
        'schema-panel-summary--generating': true,
      })}>
        <div className="schema-panel-summary__header">
          {renderHeader()}
        </div>
        <div className={classnames('schema-panel-summary__content', {
          'schema-panel-summary__content--streaming': true,
        })}
        >
          {summary.streamingText || ''}
          <span className="schema-panel-summary__cursor"></span>
        </div>
        {paragraph.type === 'paragraph' && (
          <div className="schema-panel-summary__empty-state-actions">
            <SchemaPanelAiButtons
              paragraphId={paragraph.id}
              paragraphText={paragraph.text}
              summary={summary.streamingText || currentText}
              disabled={false}
              onInsertText={onInsertText}
              onInsertChunk={onInsertChunk}
              sectionTitle={paragraph.sectionTitle}
            />
          </div>
        )}
      </div>
    )
  }

  if (summary.status === 'error') {
    return (
      <div className={classnames('schema-panel-summary', {
        'schema-panel-summary--environment': paragraph.type === 'environment',
        'schema-panel-summary--has-error': true,
      })}>
        <div className="schema-panel-summary__header">
          {renderHeader()}
        </div>
        <div className="schema-panel-summary__error-message">
          <span className="schema-panel-summary__icon">⚠️</span>
          <span className="schema-panel-summary__status">
            {summary.errorTarget === 'document' ? t('schema_panel_error_generating_document') : t('schema_panel_error_generating_summary')}
          </span>
        </div>
        <div
          className={classnames('schema-panel-summary__content', {
            'schema-panel-summary__content--editable': isEditable,
          })}
          ref={contentRef}
          contentEditable={isEditable}
          onBlur={isEditable ? handleBlur : undefined}
          onInput={(e) => {
            setCurrentText(e.currentTarget.innerText)
          }}
        >
          {summary.summary}
        </div>
        {paragraph.type === 'paragraph' && (
          <div className="schema-panel-summary__empty-state-actions">
            <SchemaPanelAiButtons
              paragraphId={paragraph.id}
              paragraphText={paragraph.text}
              summary={currentText}
              disabled={!isEditable}
              onInsertText={onInsertText}
              onInsertChunk={onInsertChunk}
              sectionTitle={paragraph.sectionTitle}
            />
          </div>
        )}
      </div>
    )
  }

  return (
    <div className={classnames('schema-panel-summary', {
      'schema-panel-summary--environment': paragraph.type === 'environment',
    })}>
      <div className="schema-panel-summary__header">
        {renderHeader()}
      </div>
      <div
        className={classnames('schema-panel-summary__content', {
          'schema-panel-summary__content--editable': isEditable,
        })}
        ref={contentRef}
        contentEditable={isEditable}
        onBlur={isEditable ? handleBlur : undefined}
        onInput={(e) => {
          setCurrentText(e.currentTarget.innerText)
        }}
      >
        {summary.summary}
      </div>
      {paragraph.type === 'paragraph' && (
        <div className="schema-panel-summary__empty-state-actions">
          <SchemaPanelAiButtons
            paragraphId={paragraph.id}
            paragraphText={paragraph.text}
            summary={currentText}
            disabled={!isEditable}
            onInsertText={onInsertText}
            onInsertChunk={onInsertChunk}
            sectionTitle={paragraph.sectionTitle}
          />
        </div>
      )}
    </div>
  )
}
