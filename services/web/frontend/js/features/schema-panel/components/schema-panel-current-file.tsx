import React, { useEffect, useRef, useCallback } from 'react'
import { EditorView } from '@codemirror/view'
import { useParagraphExtraction } from '../hooks/use-paragraph-extraction'
import { useSchemaSummaries } from '../context/schema-summaries-context'
import { useSchemaPanelHover } from '../context/schema-panel-hover-context'
import { useSchemaPanelConnector } from '../context/schema-panel-connector-context'
import { SchemaPanelEntry } from './schema-panel-entry'
import { SchemaPanelEmptyState } from './schema-panel-empty-state'
import type { ExtractedParagraph } from '../types/schema-summary'
import { positionSchemaItems } from '../utils/position-items'
import useEventListener from '@/shared/hooks/use-event-listener'
import { useEditorOpenDocContext } from '@/features/ide-react/context/editor-open-doc-context'

interface SchemaPanelCurrentFileProps {
  view: EditorView
}

export const SchemaPanelCurrentFile: React.FC<SchemaPanelCurrentFileProps> = ({
  view,
}) => {
  const containerRef = useRef<HTMLDivElement>(null)
  const paragraphs = useParagraphExtraction(view.state)
  const { state: summaryState, actions } = useSchemaSummaries()
  const { setHoveredParagraphId } = useSchemaPanelHover()
  const { registerEntry, unregisterEntry, updateEntry } = useSchemaPanelConnector()
  const registeredIdsRef = useRef<Set<string>>(new Set())
  const { currentDocumentId } = useEditorOpenDocContext()
  const docId = currentDocumentId || 'default'

  // Register entries on mount or when paragraphs change (but preserve existing entries)
  useEffect(() => {
    const currentIds = new Set(paragraphs.map(p => p.id))
    
    // Unregister entries that no longer exist
    registeredIdsRef.current.forEach(id => {
      if (!currentIds.has(id)) {
        unregisterEntry(id)
      }
    })
    
    // Register new or update existing entries
    paragraphs.forEach(para => {
      registerEntry(para.id, para.from, para.to)
    })
    
    registeredIdsRef.current = currentIds
  }, [paragraphs, registerEntry, unregisterEntry])

  // Unregister all on unmount
  useEffect(() => {
    return () => {
      registeredIdsRef.current.forEach(id => {
        unregisterEntry(id)
      })
    }
  }, [unregisterEntry])

  const handleEntryPositioned = (paragraphId: string) => {
    updateEntry(paragraphId, { isPositioned: true })
  }

  const handleEntryHover = (paragraphId: string | null) => {
    setHoveredParagraphId(paragraphId)
    // Clear previous hover state
    if (paragraphId) {
      // First clear all hover states
      paragraphs.forEach(para => {
        updateEntry(para.id, { isHovered: false })
      })
      // Then set the new hover state
      updateEntry(paragraphId, { isHovered: true })
    } else {
      // Clear all hover states when mouse leaves
      paragraphs.forEach(para => {
        updateEntry(para.id, { isHovered: false })
      })
    }
  }

  const handleGenerateSummary = (paragraph: ExtractedParagraph) => {
    actions.generateSummary(paragraph.id, paragraph.text, 'en')
  }

  const updatePositions = useCallback(() => {
    if (containerRef.current) {
      positionSchemaItems(containerRef.current)
      positionSchemaItems.flush()
    }
  }, [])

  // Position items when paragraphs or summaries change
  useEffect(() => {
    updatePositions()
  }, [paragraphs, summaryState.summaries, updatePositions])

  // Listen for position updates from entries
  useEventListener('schema-panel:position', updatePositions)

  // Listen for editor geometry changes
  useEventListener('editor:geometry-change', updatePositions)

  // Watch for entry height changes (expand/collapse)
  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const resizeObserver = new ResizeObserver(() => {
      updatePositions()
    })

    // Observe all entry elements
    const entries = container.querySelectorAll('.schema-panel-entry')
    entries.forEach(entry => resizeObserver.observe(entry))

    return () => {
      resizeObserver.disconnect()
    }
  }, [paragraphs, updatePositions])

  if (paragraphs.length === 0) {
    return <SchemaPanelEmptyState />
  }

  return (
    <div
      ref={containerRef}
      className="schema-panel-current-file"
    >
      {paragraphs.map((paragraph, index) => {
        const summary = summaryState.summaries[`${docId}-${paragraph.id}`]
        return (
          <SchemaPanelEntry
            key={paragraph.id}
            paragraph={paragraph}
            summary={summary}
            view={view}
            containerRef={containerRef}
            index={index}
            allParagraphs={paragraphs}
            onPositioned={handleEntryPositioned}
            onHover={handleEntryHover}
            onGenerateSummary={handleGenerateSummary}
          />
        )
      })}
    </div>
  )
}
