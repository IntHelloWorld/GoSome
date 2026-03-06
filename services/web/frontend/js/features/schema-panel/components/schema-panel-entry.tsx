import React, { useEffect, useRef, useState } from 'react'
import classnames from 'classnames'
import { EditorView } from '@codemirror/view'
import { SchemaPanelSummary } from './schema-panel-summary'
import { SchemaPanelAddButton } from './schema-panel-add-button'
import type { ExtractedParagraph, SchemaSummary } from '../types/schema-summary'
import { useSchemaPanelConnector } from '../context/schema-panel-connector-context'
import { positionSchemaItems } from '../utils/position-items'

interface SchemaPanelEntryProps {
  paragraph: ExtractedParagraph
  summary?: SchemaSummary
  view: EditorView
  containerRef: React.RefObject<HTMLDivElement | null>
  index: number
  allParagraphs: ExtractedParagraph[]
  onPositioned: (paragraphId: string) => void
  onHover: (paragraphId: string | null) => void
  onGenerateSummary: (paragraph: ExtractedParagraph) => void
  onCreateVirtualEntry?: (paragraphId: string, position: 'above' | 'below') => void
  onDeleteEntry?: (paragraph: ExtractedParagraph) => void
  /** External ref to expose the entry DOM element to parent */
  entryRef?: React.RefObject<HTMLDivElement | null>
}

export const SchemaPanelEntry: React.FC<SchemaPanelEntryProps> = ({
  paragraph,
  summary,
  view,
  containerRef,
  index,
  allParagraphs,
  onPositioned,
  onHover,
  onGenerateSummary,
  onCreateVirtualEntry,
  onDeleteEntry,
  entryRef: externalRef,
}) => {
  const internalRef = useRef<HTMLDivElement>(null)

  // Ref callback to sync internal and external refs
  const setEntryRef = React.useCallback((node: HTMLDivElement | null) => {
    (internalRef as React.MutableRefObject<HTMLDivElement | null>).current = node
    if (externalRef) {
      (externalRef as React.MutableRefObject<HTMLDivElement | null>).current = node
    }
  }, [externalRef])
  const [isHovered, setIsHovered] = useState(false)
  const { updateEntry, registerEntry } = useSchemaPanelConnector()
  const hasCalledOnPositioned = useRef(false)
  const insertPosRef = useRef<number>(paragraph.from)

  // Register and set entry ref with connector context
  useEffect(() => {
    // First ensure entry exists (in case parent's registerEntry hasn't run yet)
    registerEntry(paragraph.id, paragraph.from, paragraph.to)

    // Then set the ref
    updateEntry(paragraph.id, { entryRef: internalRef })

    return () => {
      updateEntry(paragraph.id, { entryRef: null })
    }
  }, [paragraph.id, paragraph.from, paragraph.to, updateEntry, registerEntry])

  useEffect(() => {
    const updatePosition = () => {
      view.requestMeasure({
        read: () => {
          const fromPos = view.coordsAtPos(paragraph.from)

          if (fromPos && containerRef.current) {
            const scrollTop = view.scrollDOM.scrollTop

            // Paragraph's absolute position from the top of scrollDOM content
            const absoluteParagraphTop = fromPos.top + scrollTop

            // Container's absolute position from the top of scrollDOM content
            // The container starts at the top of the scrollDOM (same level as contentDOM)
            const containerStyle = window.getComputedStyle(containerRef.current)
            const containerPaddingTop = parseFloat(containerStyle.paddingTop) || 0

            // Entry position relative to container's content area
            const entryTop = absoluteParagraphTop - containerPaddingTop

            return entryTop
          }
          // Paragraph not visible in CodeMirror's virtual viewport — skip update
          return null
        },
        write: (entryTop) => {
          if (entryTop === null) return // Keep last known position
          // Directly update DOM — bypasses React to avoid style.top conflicts
          const el = internalRef.current
          if (el) {
            el.dataset.top = String(entryTop)
          }
          onPositioned(paragraph.id)
          // Immediately run overlap prevention within this frame
          if (containerRef.current) {
            positionSchemaItems(containerRef.current)
            positionSchemaItems.flush()
          }
        },
      })
    }

    updatePosition()

    const handleScroll = () => {
      updatePosition()
    }
    view.scrollDOM.addEventListener('scroll', handleScroll)

    return () => {
      view.scrollDOM.removeEventListener('scroll', handleScroll)
    }
  }, [paragraph.from, view, paragraph.id, onPositioned, containerRef])

  const handleMouseEnter = () => {
    setIsHovered(true)
    onHover(paragraph.id)
  }

  const handleMouseLeave = () => {
    setIsHovered(false)
    onHover(null)
  }

  const handleGenerateClick = () => {
    if (!summary) {
      onGenerateSummary(paragraph)
    }
  }

  const handleInsertText = (text: string) => {
    view.dispatch({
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
        changes: {
          from: paragraph.from,
          to: paragraph.to,
          insert: chunk
        }
      })
      insertPosRef.current = paragraph.from + chunk.length
    } else {
      view.dispatch({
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
  })

  return (
    <div
      ref={setEntryRef}
      className={entryClassName}
      data-pos={index}
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
      }}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      {isHovered && onCreateVirtualEntry && (
        <SchemaPanelAddButton
          position="above"
          onAdd={() => onCreateVirtualEntry(paragraph.id, 'above')}
        />
      )}
      <div className="schema-panel-entry-content">
        <SchemaPanelSummary
          paragraph={paragraph}
          summary={summary}
          allParagraphs={allParagraphs}
          onGenerate={handleGenerateClick}
          onInsertText={handleInsertText}
          onInsertChunk={handleInsertChunk}
          onDeleteEntry={onDeleteEntry ? () => onDeleteEntry(paragraph) : undefined}
          isHovered={isHovered}
        />
      </div>
      {isHovered && onCreateVirtualEntry && (
        <SchemaPanelAddButton
          position="below"
          onAdd={() => onCreateVirtualEntry(paragraph.id, 'below')}
        />
      )}
    </div>
  )
}
