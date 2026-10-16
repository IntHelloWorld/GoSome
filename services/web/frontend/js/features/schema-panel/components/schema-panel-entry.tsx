import React, { useRef, useState } from 'react'
import classnames from 'classnames'
import { EditorView } from '@codemirror/view'
import { SchemaPanelSummary } from './schema-panel-summary'
import { SchemaPanelAddButton } from './schema-panel-add-button'
import type { ExtractedParagraph } from '@/features/block-structure'
import type { SummaryView } from '../utils/project-block-views'
import { composerGeneratedSourceAnnotation } from '@/features/composer/utils/composer-editor-annotations'
import { useTranslation } from 'react-i18next'
import { getComposerParagraphBlocks } from '@/features/source-editor/utils/composer-paragraphs'
import { Card } from '@/shared/components/ui/card'

interface SchemaPanelEntryProps {
  paragraph: ExtractedParagraph
  summary?: SummaryView
  view: EditorView
  top?: number
  isActive?: boolean
  allParagraphs: ExtractedParagraph[]
  onHover: (paragraphId: string | null) => void
  onInsertComposerParagraph?: (
    paragraphId: string,
    position: 'above' | 'below'
  ) => void
  onDeleteEntry?: (paragraph: ExtractedParagraph) => void
}

export const SchemaPanelEntry: React.FC<SchemaPanelEntryProps> = ({
  paragraph,
  summary,
  view,
  top,
  isActive = false,
  allParagraphs,
  onHover,
  onInsertComposerParagraph,
  onDeleteEntry,
}) => {
  const { t } = useTranslation()
  const [isHovered, setIsHovered] = useState(false)
  const [isFocusWithin, setIsFocusWithin] = useState(false)
  const insertPosRef = useRef(0)
  const preparedSourceRef = useRef<string | null>(null)

  const handleMouseEnter = () => {
    setIsHovered(true)
    onHover(paragraph.id)
  }

  const handleMouseLeave = () => {
    if (isFocusWithin) {
      return
    }
    setIsHovered(false)
    onHover(null)
  }

  const getCurrentInsertionTarget = () => {
    const currentParagraph = getComposerParagraphBlocks(view.state).find(
      block => block.id === paragraph.id
    )
    if (!currentParagraph) {
      throw new Error(t('schema_panel_target_changed_before_insert'))
    }

    return {
      from: currentParagraph.contentFrom,
      to: currentParagraph.contentTo,
      text: view.state.doc.sliceString(
        currentParagraph.contentFrom,
        currentParagraph.contentTo
      ),
    }
  }

  const handlePrepareInsert = () => {
    preparedSourceRef.current = getCurrentInsertionTarget().text
  }

  const getValidatedInsertionTarget = () => {
    const preparedSource = preparedSourceRef.current
    const currentTarget = getCurrentInsertionTarget()
    if (preparedSource === null || currentTarget.text !== preparedSource) {
      throw new Error(t('schema_panel_target_changed_before_insert'))
    }
    preparedSourceRef.current = null
    return currentTarget
  }

  const handleInsertText = (text: string) => {
    const target = getValidatedInsertionTarget()
    view.dispatch({
      annotations: composerGeneratedSourceAnnotation.of(true),
      changes: {
        from: target.from,
        to: target.to,
        insert: text,
      },
    })
  }

  const handleInsertChunk = (chunk: string, isFirstChunk: boolean) => {
    if (isFirstChunk) {
      const target = getValidatedInsertionTarget()
      view.dispatch({
        annotations: composerGeneratedSourceAnnotation.of(true),
        changes: {
          from: target.from,
          to: target.to,
          insert: chunk,
        },
      })
      insertPosRef.current = target.from + chunk.length
    } else {
      view.dispatch({
        annotations: composerGeneratedSourceAnnotation.of(true),
        changes: {
          from: insertPosRef.current,
          insert: chunk,
        },
      })
      insertPosRef.current += chunk.length
    }
  }

  const entryClassName = classnames('schema-panel-entry', {
    'schema-panel-entry--hovered': isHovered,
    'schema-panel-entry--active': isActive,
  })

  return (
    <Card
      size="sm"
      className={classnames(
        entryClassName,
        'tw:overflow-visible tw:rounded-lg tw:bg-card tw:py-2.5 tw:text-xs'
      )}
      data-paragraph-id={paragraph.id}
      style={{
        position: 'absolute',
        visibility: top === undefined ? 'hidden' : 'visible',
        transition: 'top .3s, left .1s, right .1s',
        left: 'var(--spacing-03)',
        right: 'var(--spacing-03)',
        ...(top === undefined ? {} : { top }),
      }}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onFocusCapture={() => {
        setIsFocusWithin(true)
        setIsHovered(true)
        onHover(paragraph.id)
      }}
      onBlurCapture={e => {
        const nextTarget = e.relatedTarget as Node | null
        if (nextTarget && e.currentTarget.contains(nextTarget)) {
          return
        }

        setIsFocusWithin(false)

        if (!e.currentTarget.matches(':hover')) {
          setIsHovered(false)
          onHover(null)
        }
      }}
    >
      {isHovered && onInsertComposerParagraph && (
        <SchemaPanelAddButton
          position="above"
          onAdd={() => onInsertComposerParagraph(paragraph.id, 'above')}
        />
      )}
      <div className="schema-panel-entry-content">
        <SchemaPanelSummary
          paragraph={paragraph}
          summary={summary}
          allParagraphs={allParagraphs}
          onPrepareInsert={handlePrepareInsert}
          onInsertText={handleInsertText}
          onInsertChunk={handleInsertChunk}
          onDeleteEntry={
            onDeleteEntry ? () => onDeleteEntry(paragraph) : undefined
          }
        />
      </div>
      {isHovered && onInsertComposerParagraph && (
        <SchemaPanelAddButton
          position="below"
          onAdd={() => onInsertComposerParagraph(paragraph.id, 'below')}
        />
      )}
    </Card>
  )
}
