import React, { useRef, useState } from 'react'
import classnames from 'classnames'
import { EditorView } from '@codemirror/view'
import { SchemaPanelSummary } from './schema-panel-summary'
import { SchemaPanelAddButton } from './schema-panel-add-button'
import type { ExtractedParagraph } from '@/features/block-structure'
import type { SummaryView } from '../utils/project-block-views'
import { composerGeneratedSourceAnnotation } from '@/features/composer/utils/composer-editor-annotations'
import { useTranslation } from 'react-i18next'

interface SchemaPanelEntryProps {
  paragraph: ExtractedParagraph
  summary?: SummaryView
  view: EditorView
  top?: number
  isActive?: boolean
  allParagraphs: ExtractedParagraph[]
  onHover: (paragraphId: string | null) => void
  onInsertComposerParagraph?: (paragraphId: string, position: 'above' | 'below') => void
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
  const insertPosRef = useRef<number>(paragraph.from)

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

  const handleInsertText = (text: string) => {
    const currentText = view.state.doc.sliceString(paragraph.from, paragraph.to)
    if (currentText !== paragraph.text) {
      throw new Error(
        t('schema_panel_target_changed_before_insert')
      )
    }
    view.dispatch({
      annotations: composerGeneratedSourceAnnotation.of(true),
      changes: {
        from: paragraph.from,
        to: paragraph.to,
        insert: text
      }
    })
  }

  const handleInsertChunk = (chunk: string, isFirstChunk: boolean) => {
    if (isFirstChunk) {
      const currentText = view.state.doc.sliceString(
        paragraph.from,
        paragraph.to
      )
      if (currentText !== paragraph.text) {
        throw new Error(
          t('schema_panel_target_changed_before_insert')
        )
      }
      view.dispatch({
        annotations: composerGeneratedSourceAnnotation.of(true),
        changes: {
          from: paragraph.from,
          to: paragraph.to,
          insert: chunk
        }
      })
      insertPosRef.current = paragraph.from + chunk.length
    } else {
      view.dispatch({
        annotations: composerGeneratedSourceAnnotation.of(true),
        changes: {
          from: insertPosRef.current,
          insert: chunk
        }
      })
      insertPosRef.current += chunk.length
    }
  }

  const entryClassName = classnames('schema-panel-entry', {
    'schema-panel-entry--hovered': isHovered,
    'schema-panel-entry--active': isActive,
  })

  return (
    <div
      className={entryClassName}
      data-paragraph-id={paragraph.id}
      style={{
        position: 'absolute',
        visibility: top === undefined ? 'hidden' : 'visible',
        transition: 'top .3s, left .1s, right .1s',
        left: 0,
        right: 0,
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
          onInsertText={handleInsertText}
          onInsertChunk={handleInsertChunk}
          onDeleteEntry={onDeleteEntry ? () => onDeleteEntry(paragraph) : undefined}
        />
      </div>
      {isHovered && onInsertComposerParagraph && (
        <SchemaPanelAddButton
          position="below"
          onAdd={() => onInsertComposerParagraph(paragraph.id, 'below')}
        />
      )}
    </div>
  )
}
