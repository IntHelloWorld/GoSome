import React, { useEffect, useRef, useState } from 'react'
import classnames from 'classnames'
import { EditorView } from '@codemirror/view'
import { SchemaPanelSummary } from './schema-panel-summary'
import type { ExtractedParagraph, SchemaSummary } from '../types/schema-summary'
import { useSchemaPanelConnector } from '../context/schema-panel-connector-context'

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
}) => {
  const entryRef = useRef<HTMLDivElement>(null)
  const [top, setTop] = useState<number>(0)
  const [isHovered, setIsHovered] = useState(false)
  const { updateEntry, registerEntry } = useSchemaPanelConnector()
  const hasCalledOnPositioned = useRef(false)
  const insertPosRef = useRef<number>(paragraph.from)

  // Register and set entry ref with connector context
  useEffect(() => {
    // First ensure entry exists (in case parent's registerEntry hasn't run yet)
    registerEntry(paragraph.id, paragraph.from, paragraph.to)

    // Then set the ref
    updateEntry(paragraph.id, { entryRef })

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
          return 0
        },
        write: (entryTop) => {
          setTop(entryTop)
          onPositioned(paragraph.id)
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
      ref={entryRef}
      className={entryClassName}
      data-top={top}
      data-pos={index}
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
      }}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      <div className="schema-panel-entry-content">
        <SchemaPanelSummary
          paragraph={paragraph}
          summary={summary}
          allParagraphs={allParagraphs}
          onGenerate={handleGenerateClick}
          onInsertText={handleInsertText}
          onInsertChunk={handleInsertChunk}
        />
      </div>
    </div>
  )
}
