import React, { useEffect, useRef, useState } from 'react'
import classnames from 'classnames'
import { EditorView } from '@codemirror/view'
import { SchemaPanelSummary } from './schema-panel-summary'
import { SchemaPanelAddButton } from './schema-panel-add-button'
import type { ExtractedParagraph } from '../types/extracted-paragraph'
import type { SummaryView } from '../utils/project-block-views'
import { composerGeneratedSourceAnnotation } from '@/features/composer/utils/composer-editor-annotations'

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
  const hasReceivedInitialTopRef = useRef(false)
  const initialTopAnimationFrameRef = useRef<number | null>(null)
  const [isHovered, setIsHovered] = useState(false)
  const [isFocusWithin, setIsFocusWithin] = useState(false)
  const [enablePositionTransition, setEnablePositionTransition] = useState(false)
  const [isAppearing, setIsAppearing] = useState(false)
  const insertPosRef = useRef<number>(paragraph.from)

  useEffect(() => {
    if (top === undefined || hasReceivedInitialTopRef.current) {
      return
    }

    hasReceivedInitialTopRef.current = true
    setIsAppearing(true)
    setEnablePositionTransition(false)

    initialTopAnimationFrameRef.current = requestAnimationFrame(() => {
      setEnablePositionTransition(true)
      initialTopAnimationFrameRef.current = null
    })

    const timeout = window.setTimeout(() => {
      setIsAppearing(false)
    }, 180)

    return () => {
      window.clearTimeout(timeout)
      if (initialTopAnimationFrameRef.current !== null) {
        cancelAnimationFrame(initialTopAnimationFrameRef.current)
        initialTopAnimationFrameRef.current = null
      }
    }
  }, [top])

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
    'schema-panel-entry--environment': paragraph.type === 'environment',
    'schema-panel-entry--hovered': isHovered,
    'schema-panel-entry--active': isActive,
    'schema-panel-entry--appearing': isAppearing,
  })

  return (
    <div
      className={entryClassName}
      data-paragraph-id={paragraph.id}
      style={{
        position: 'absolute',
        visibility: top === undefined ? 'hidden' : 'visible',
        transition: enablePositionTransition ? 'top .3s, left .1s, right .1s' : 'none',
        left: 0,
        right: 0,
        top: top ?? 0,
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
