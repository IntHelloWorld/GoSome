import React, { useEffect, useLayoutEffect, useRef, useState, useCallback } from 'react'
import { EditorView } from '@codemirror/view'
import { useSchemaSummaries } from '../context/schema-summaries-context'
import { useSchemaPanelHover } from '../context/schema-panel-hover-context'
import { useSchemaPanelConnector } from '../context/schema-panel-connector-context'
import { SchemaPanelEntry } from './schema-panel-entry'
import { SchemaPanelEmptyState } from './schema-panel-empty-state'
import { SchemaPanelVirtualEntry } from './schema-panel-virtual-entry'
import type { ExtractedParagraph, SchemaSummary } from '../types/schema-summary'
import { positionSchemaItems } from '../utils/position-items'
import useEventListener from '@/shared/hooks/use-event-listener'
import { useEditorOpenDocContext } from '@/features/ide-react/context/editor-open-doc-context'
import { useProjectContext } from '@/shared/context/project-context'
import { putJSON, deleteJSON } from '@/infrastructure/fetch-json'
import { DocExtraction } from '../hooks/use-project-extraction'

interface SchemaPanelCurrentFileProps {
  view: EditorView
  extractions: DocExtraction[]
  loading: boolean
}

interface LocalVirtualEntry {
  id: string
  insertAfterParagraphId: string // '' means at the top
  insertPosition: number
  sectionTitle?: string
  summary?: string
  status: 'editing' | 'generating' | 'error'
  streamingText?: string
  persisted: boolean // whether it's been saved to backend
  position: 'above' | 'below' // relative to anchor paragraph
  anchorParagraphId: string // the paragraph this virtual entry is anchored to
  initialTop?: number // pre-calculated initial top position for flicker-free rendering
}

export const SchemaPanelCurrentFile: React.FC<SchemaPanelCurrentFileProps> = ({
  view,
  extractions,
  loading: extractionLoading,
}) => {
  const containerRef = useRef<HTMLDivElement>(null)
  const { state: summaryState, actions } = useSchemaSummaries()
  const { setHoveredParagraphId } = useSchemaPanelHover()
  const { registerEntry, unregisterEntry, updateEntry } = useSchemaPanelConnector()
  const registeredIdsRef = useRef<Set<string>>(new Set())
  const { currentDocumentId } = useEditorOpenDocContext()
  const { projectId } = useProjectContext()
  const docId = currentDocumentId || 'default'

  // Look up extraction for current file
  const docData = extractions.find(d => d.docId === docId)
  const paragraphs: ExtractedParagraph[] = docData ? docData.paragraphs : []
  const loading = extractionLoading

  const [virtualEntries, setVirtualEntries] = useState<LocalVirtualEntry[]>([])
  const virtualEntriesRef = useRef<LocalVirtualEntry[]>(virtualEntries)
  virtualEntriesRef.current = virtualEntries
  const initializedRef = useRef(false)
  const entryRefsMap = useRef<Map<string, React.RefObject<HTMLDivElement | null>>>(new Map())

  // Initialize virtual entries from backend summaries on first load
  useEffect(() => {
    if (initializedRef.current) return
    const summariesArray = Object.values(summaryState.summaries) as SchemaSummary[]
    const backendVirtuals = summariesArray.filter(s => s.isVirtual)
    if (backendVirtuals.length > 0 || Object.keys(summaryState.summaries).length > 0) {
      initializedRef.current = true
      if (backendVirtuals.length > 0) {
        setVirtualEntries(backendVirtuals.map(s => ({
          id: s.paragraphId,
          insertAfterParagraphId: s.insertAfter || '',
          insertPosition: s.insertPosition || s.from || 0,
          sectionTitle: s.sectionTitle,
          summary: s.summary,
          status: 'editing' as const,
          persisted: true,
          position: (s.position || 'below') as 'above' | 'below',
          anchorParagraphId: s.anchorParagraphId || s.insertAfter || '',
        })))
      }
    }
  }, [summaryState.summaries])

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

  // Track paragraphs already synced to DB to avoid duplicate PUT requests
  const syncedIdsRef = useRef<Set<string>>(new Set())

  // Auto-sync extracted paragraphs to DB: create empty summary records
  // for any newly detected paragraphs (including figures/tables) so that
  // the Overview tab can display them even before summaries are generated.
  useEffect(() => {
    if (!paragraphs.length) return

    const newParagraphs = paragraphs.filter(
      p => !summaryState.summaries[p.id] && !p.id.startsWith('virtual-') && !syncedIdsRef.current.has(p.id)
    )

    if (newParagraphs.length === 0) return

    // Mark as synced before sending to prevent retries
    for (const para of newParagraphs) {
      syncedIdsRef.current.add(para.id)
    }

    // Batch upsert in parallel (fire-and-forget)
    for (const para of newParagraphs) {
      putJSON(`/project/${projectId}/docs/${docId}/summaries/${para.id}`, {
        body: {
          summary: '',
          sectionTitle: para.sectionTitle,
          sectionLevel: para.sectionLevel,
          language: 'en',
          from: para.from,
          to: para.to,
          syncStatus: 'empty',
        },
      }).catch(error => {
        // Remove from synced set so it can be retried
        syncedIdsRef.current.delete(para.id)
        console.error('[SchemaPanelCurrentFile] Failed to auto-sync entry:', para.id, error)
      })
    }
  }, [paragraphs, summaryState.summaries, projectId, docId])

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

  // Create a local virtual entry (no AI call yet)
  const handleCreateVirtualEntry = useCallback((paragraphId: string, position: 'above' | 'below') => {
    const paragraph = paragraphs.find(p => p.id === paragraphId)
    if (!paragraph) return

    const insertPosition = position === 'above' ? paragraph.from : paragraph.to
    const insertAfterParagraphId = position === 'above'
      ? (paragraphs.find((_, i) => paragraphs[i + 1]?.id === paragraphId)?.id || '')
      : paragraphId

    const virtualId = `virtual-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`

    // Pre-calculate initial top from anchor entry's current DOM position
    let initialTop: number | undefined
    const anchorRef = entryRefsMap.current.get(paragraphId)
    if (anchorRef?.current) {
      const anchorEl = anchorRef.current
      // Read desired position from data-top (document coordinate), consistent with virtual entry's updatePosition
      const anchorTop = parseFloat(anchorEl.dataset.top || '0')
      const anchorHeight = anchorEl.offsetHeight
      if (position === 'above') {
        initialTop = Math.max(0, anchorTop - 150 - 8)
      } else {
        initialTop = anchorTop + anchorHeight + 8
      }
    }

    const sectionTitle = summaryState.summaries[paragraphId]?.sectionTitle

    setVirtualEntries(prev => [...prev, {
      id: virtualId,
      insertAfterParagraphId,
      insertPosition,
      sectionTitle,
      status: 'editing',
      persisted: false,
      position,
      anchorParagraphId: paragraphId,
      initialTop,
    }])

    // Immediately persist to backend (fire-and-forget)
    putJSON(`/project/${projectId}/docs/${docId}/summaries/${virtualId}`, {
      body: {
        summary: '',
        sectionTitle,
        language: 'en',
        from: insertPosition,
        to: insertPosition,
        isVirtual: true,
        insertAfter: insertAfterParagraphId,
        insertPosition,
        position,
        anchorParagraphId: paragraphId,
      }
    }).then(() => {
      setVirtualEntries(prev =>
        prev.map(v => v.id === virtualId ? { ...v, persisted: true } : v)
      )
    }).catch(error => {
      console.error('[SchemaPanelCurrentFile] Failed to persist new virtual entry:', error)
    })
  }, [paragraphs, summaryState.summaries, projectId, docId])

  // Save virtual entry to backend (called on text change and blur)
  const handleVirtualSave = useCallback(async (virtualId: string, summaryText: string) => {
    setVirtualEntries(prev =>
      prev.map(v => v.id === virtualId ? { ...v, summary: summaryText } : v)
    )

    const entry = virtualEntriesRef.current.find(v => v.id === virtualId)
    if (!entry) return

    try {
      await putJSON(`/project/${projectId}/docs/${docId}/summaries/${virtualId}`, {
        body: {
          summary: summaryText,
          sectionTitle: entry.sectionTitle,
          language: 'en',
          from: entry.insertPosition,
          to: entry.insertPosition,
          isVirtual: true,
          insertAfter: entry.insertAfterParagraphId,
          insertPosition: entry.insertPosition,
          position: entry.position,
          anchorParagraphId: entry.anchorParagraphId,
        }
      })
      setVirtualEntries(prev =>
        prev.map(v => v.id === virtualId ? { ...v, persisted: true } : v)
      )
    } catch (error) {
      console.error('[SchemaPanelCurrentFile] Failed to save virtual entry:', error)
    }
  }, [projectId, docId])

  // When user clicks Generate in a virtual entry
  const handleVirtualGenerate = useCallback((virtualId: string, summary: string) => {
    const entry = virtualEntriesRef.current.find(v => v.id === virtualId)
    if (!entry) return

    // Mark as generating
    setVirtualEntries(prev =>
      prev.map(v => v.id === virtualId ? { ...v, status: 'generating' as const, summary } : v)
    )

    // Create a chunk handler
    let currentInsertPos = entry.insertPosition
    const isAbove = entry.position === 'above'
    let isFirst = true
    const onChunk = (chunk: string, isFirstChunk: boolean) => {
      if (isFirstChunk || isFirst) {
        if (isAbove) {
          // For 'above': insert chunk + '\n\n' in a single dispatch
          // Advance cursor by only chunk.length so subsequent chunks
          // are inserted before the '\n\n' separator
          view.dispatch({
            changes: {
              from: currentInsertPos,
              insert: chunk + '\n\n'
            }
          })
          currentInsertPos += chunk.length
        } else {
          // For 'below': insert '\n\n' + chunk after the current paragraph
          const insertText = '\n\n' + chunk
          view.dispatch({
            changes: {
              from: currentInsertPos,
              insert: insertText
            }
          })
          currentInsertPos += insertText.length
        }
        isFirst = false
      } else {
        view.dispatch({
          changes: {
            from: currentInsertPos,
            insert: chunk
          }
        })
        currentInsertPos += chunk.length
      }
    }

    actions.addVirtualParagraph({
      summary,
      insertAfterParagraphId: entry.insertAfterParagraphId,
      insertPosition: entry.insertPosition,
      sectionTitle: entry.sectionTitle,
      onChunk,
    }).then(async () => {
      // Remove virtual entry from local state
      setVirtualEntries(prev => prev.filter(v => v.id !== virtualId))
      // Also delete the original persisted virtual entry from the backend
      if (entry.persisted) {
        try {
          await deleteJSON(`/project/${projectId}/docs/${docId}/summaries/${virtualId}`)
        } catch (error) {
          console.error('[SchemaPanelCurrentFile] Failed to delete original virtual entry after generation:', error)
        }
      }
    }).catch(() => {
      // Mark as error
      setVirtualEntries(prev =>
        prev.map(v => v.id === virtualId ? { ...v, status: 'error' as const } : v)
      )
    })
  }, [view, actions, projectId, docId])

  // Delete a virtual entry (user cancelled)
  const handleVirtualDelete = useCallback(async (virtualId: string) => {
    const entry = virtualEntriesRef.current.find(v => v.id === virtualId)
    // Delete from backend if persisted
    if (entry?.persisted) {
      try {
        await deleteJSON(`/project/${projectId}/docs/${docId}/summaries/${virtualId}`)
      } catch (error) {
        console.error('[SchemaPanelCurrentFile] Failed to delete virtual entry:', error)
      }
    }
    setVirtualEntries(prev => prev.filter(v => v.id !== virtualId))
  }, [projectId, docId])

  // Cancel generation of a virtual entry
  const handleVirtualCancel = useCallback((virtualId: string) => {
    actions.cancelGeneration(virtualId)
    setVirtualEntries(prev => prev.filter(v => v.id !== virtualId))
  }, [actions])

  // Delete a normal entry (summary + editor paragraph text)
  const handleDeleteEntry = useCallback(async (paragraph: ExtractedParagraph) => {
    try {
      // 1. Delete summary from backend
      await actions.deleteSummary(paragraph.id)
    } catch (error) {
      console.error('[SchemaPanelCurrentFile] Failed to delete summary:', error)
    }

    // 2. Delete paragraph text from editor, including appropriate blank line
    const docLength = view.state.doc.length
    const docText = view.state.doc.toString()
    let deleteFrom = paragraph.from
    let deleteTo = paragraph.to

    const isFirstParagraph = paragraphs[0]?.id === paragraph.id
    const isLastParagraph = paragraphs[paragraphs.length - 1]?.id === paragraph.id

    if (isFirstParagraph && !isLastParagraph) {
      // First paragraph: remove trailing blank line (\n\n)
      const afterText = docText.substring(deleteTo)
      const trailingMatch = afterText.match(/^\n\n/)
      if (trailingMatch) {
        deleteTo += trailingMatch[0].length
      }
    } else if (!isFirstParagraph) {
      // Middle or last paragraph: remove leading blank line (\n\n)
      const beforeText = docText.substring(0, deleteFrom)
      const leadingMatch = beforeText.match(/\n\n$/)
      if (leadingMatch) {
        deleteFrom -= leadingMatch[0].length
      }
    }

    // Clamp to document bounds
    deleteFrom = Math.max(0, deleteFrom)
    deleteTo = Math.min(docLength, deleteTo)

    view.dispatch({
      changes: {
        from: deleteFrom,
        to: deleteTo,
        insert: ''
      }
    })
  }, [view, paragraphs, actions])

  const updatePositions = useCallback(() => {
    if (containerRef.current) {
      positionSchemaItems(containerRef.current)
      positionSchemaItems.flush()
    }
  }, [])

  // Position items when paragraphs, summaries or virtual entries change
  // useLayoutEffect ensures positioning completes before browser paint
  useLayoutEffect(() => {
    updatePositions()
  }, [paragraphs, summaryState.summaries, virtualEntries, updatePositions])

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
    const entries = container.querySelectorAll('.schema-panel-entry, .schema-panel-virtual-entry')
    entries.forEach(entry => resizeObserver.observe(entry))

    return () => {
      resizeObserver.disconnect()
    }
  }, [paragraphs, updatePositions])

  if (paragraphs.length === 0) {
    return <SchemaPanelEmptyState />
  }

  // Helper: get or create a stable ref for a paragraph entry
  const getEntryRef = (paragraphId: string) => {
    if (!entryRefsMap.current.has(paragraphId)) {
      entryRefsMap.current.set(paragraphId, React.createRef<HTMLDivElement>())
    }
    return entryRefsMap.current.get(paragraphId)!
  }

  // Compute sortOrder for each virtual entry based on its anchor paragraph index
  const getSortOrder = (v: LocalVirtualEntry) => {
    const anchorIndex = paragraphs.findIndex(p => p.id === v.anchorParagraphId)
    if (anchorIndex < 0) return -0.5 // top-level virtual entries
    return v.position === 'above' ? anchorIndex - 0.5 : anchorIndex + 0.5
  }

  return (
    <div
      ref={containerRef}
      className="schema-panel-current-file"
    >
      {paragraphs.map((paragraph, index) => {
        const summary = summaryState.summaries[paragraph.id]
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
            onCreateVirtualEntry={handleCreateVirtualEntry}
            onDeleteEntry={handleDeleteEntry}
            entryRef={getEntryRef(paragraph.id)}
          />
        )
      })}

      {/* All virtual entries rendered flat with absolute positioning */}
      {virtualEntries.map(v => (
        <SchemaPanelVirtualEntry
          key={v.id}
          virtualId={v.id}
          initialSummary={v.summary}
          isGenerating={v.status === 'generating'}
          hasError={v.status === 'error'}
          streamingText={v.streamingText}
          anchorEntryRef={getEntryRef(v.anchorParagraphId)}
          position={v.position}
          sortOrder={getSortOrder(v)}
          initialTop={v.initialTop}
          onGenerate={handleVirtualGenerate}
          onDelete={handleVirtualDelete}
          onCancel={handleVirtualCancel}
          onSave={handleVirtualSave}
        />
      ))}
    </div>
  )
}
