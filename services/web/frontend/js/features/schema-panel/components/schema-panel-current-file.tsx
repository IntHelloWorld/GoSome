import React, {
  useEffect,
  useLayoutEffect,
  useRef,
  useCallback,
  useMemo,
  useState,
} from 'react'
import { EditorView } from '@codemirror/view'
import { useSchemaPanelHover } from '../context/schema-panel-hover-context'
import { SchemaPanelEntry } from './schema-panel-entry'
import { SchemaPanelEmptyState } from './schema-panel-empty-state'
import type { ExtractedParagraph } from '@/features/block-structure'
import { positionSchemaItems } from '../utils/position-schema-items'
import { useEditorOpenDocContext } from '@/features/ide-react/context/editor-open-doc-context'
import { useEditorSelectionContext } from '@/shared/context/editor-selection-context'
import {
  getComposerParagraphBlocks,
  insertComposerParagraphRelativeToSource,
} from '@/features/source-editor/utils/composer-paragraphs'
import { debounce } from 'lodash'
import { useProjectBlocks } from '@/features/composer/context/project-blocks-context'
import { getComposerIdentityId } from '@/features/composer/types/composer'
import { composerGeneratedSourceAnnotation } from '@/features/composer/utils/composer-editor-annotations'
import type { ParagraphEntryBlock } from '../utils/project-block-views'
import {
  isRenderableParagraphBlock,
  toExtractedParagraph,
  toSummaryView,
} from '../utils/project-block-views'

interface LayoutViewport {
  top: number
  bottom: number
  center: number
}

const entryVerticalMargins = new WeakMap<HTMLDivElement, number>()

function areNumberMapsEqual(a: Map<string, number>, b: Map<string, number>) {
  if (a === b) return true
  if (a.size !== b.size) return false
  for (const [key, value] of a) {
    if (b.get(key) !== value) {
      return false
    }
  }
  return true
}

function isViewportEqual(a: LayoutViewport, b: LayoutViewport) {
  return a.top === b.top && a.bottom === b.bottom && a.center === b.center
}

function getWheelDeltaY(event: WheelEvent, viewportHeight: number) {
  if (event.deltaMode === WheelEvent.DOM_DELTA_LINE) {
    return event.deltaY * 16
  }
  if (event.deltaMode === WheelEvent.DOM_DELTA_PAGE) {
    return event.deltaY * viewportHeight
  }
  return event.deltaY
}

function canNestedSummaryContentScroll(event: WheelEvent, deltaY: number) {
  const target =
    event.target instanceof Element
      ? event.target
      : event.target instanceof Node
        ? event.target.parentElement
        : null
  const scrollable = target?.closest<HTMLElement>(
    '.schema-panel-summary__content'
  )

  if (!scrollable) {
    return false
  }

  if (deltaY < 0) {
    return scrollable.scrollTop > 0
  }

  return (
    scrollable.scrollTop + scrollable.clientHeight < scrollable.scrollHeight
  )
}

function getEntryVerticalMargins(element: HTMLDivElement) {
  const cachedMargins = entryVerticalMargins.get(element)
  if (cachedMargins !== undefined) {
    return cachedMargins
  }

  const style = window.getComputedStyle(element)
  const marginTop = Math.ceil(parseFloat(style.marginTop) || 0)
  const marginBottom = Math.ceil(parseFloat(style.marginBottom) || 0)
  const margins = marginTop + marginBottom
  entryVerticalMargins.set(element, margins)

  return margins
}

function getEntryOuterHeight(entry: ResizeObserverEntry) {
  const borderBoxSize = entry.borderBoxSize?.[0]
  const height = borderBoxSize?.blockSize ?? entry.contentRect.height

  return (
    Math.ceil(height) + getEntryVerticalMargins(entry.target as HTMLDivElement)
  )
}

function getComposerBlockDeletionChange(
  source: string,
  from: number,
  to: number
) {
  const hasContentBefore = source.slice(0, from).trim().length > 0
  const hasContentAfter = source.slice(to).trim().length > 0
  let deleteFrom = from
  let deleteTo = to

  if (hasContentBefore) {
    while (deleteFrom > 0 && /\s/.test(source[deleteFrom - 1])) {
      deleteFrom -= 1
    }
  }

  if (hasContentAfter) {
    while (deleteTo < source.length && /\s/.test(source[deleteTo])) {
      deleteTo += 1
    }
  }

  return {
    from: deleteFrom,
    to: deleteTo,
    insert: hasContentBefore && hasContentAfter ? '\n\n' : '',
  }
}

export const SchemaPanelCurrentFile: React.FC<{ view: EditorView }> = ({
  view,
}) => {
  const containerRef = useRef<HTMLDivElement>(null)
  const containerPaddingTopRef = useRef<number | null>(null)
  const {
    getBlocksByDoc,
    getSummaryByParagraphId,
    createEmptySummary,
    deleteSummary,
    loading,
    error,
  } = useProjectBlocks()
  const { hoveredParagraphId, setHoveredParagraphId } = useSchemaPanelHover()
  const { currentDocumentId } = useEditorOpenDocContext()
  const { editorSelection } = useEditorSelectionContext()
  const docId = currentDocumentId

  const paragraphBlocks = useMemo(
    () =>
      (docId ? getBlocksByDoc(docId) : [])
        .filter(isRenderableParagraphBlock)
        .sort((left, right) => (left.from ?? 0) - (right.from ?? 0)),
    [docId, getBlocksByDoc]
  )
  const paragraphs: ExtractedParagraph[] = useMemo(
    () => paragraphBlocks.map(toExtractedParagraph),
    [paragraphBlocks]
  )
  const paragraphBlocksById = useMemo(() => {
    const map = new Map<string, ParagraphEntryBlock>()
    for (const block of paragraphBlocks) {
      const paragraphId = getComposerIdentityId(block, 'paragraph')
      if (paragraphId) {
        map.set(paragraphId, block)
      }
    }
    return map
  }, [paragraphBlocks])

  const paragraphOrderKey = useMemo(
    () => paragraphs.map(paragraph => paragraph.id).join('|'),
    [paragraphs]
  )
  const paragraphsRef = useRef(paragraphs)
  paragraphsRef.current = paragraphs

  const previousTopsRef = useRef<Map<string, number>>(new Map())
  const [anchorTops, setAnchorTops] = useState<Map<string, number>>(new Map())
  const [entryHeights, setEntryHeights] = useState<Map<string, number>>(
    new Map()
  )
  const [displayTops, setDisplayTops] = useState<Map<string, number>>(new Map())
  const [sourceScrollOffset, setSourceScrollOffset] = useState(0)
  const [topRevealOffset, setTopRevealOffset] = useState(0)
  const topRevealOffsetRef = useRef(0)
  const [viewport, setViewport] = useState<LayoutViewport>({
    top: 0,
    bottom: 0,
    center: 0,
  })

  // Track paragraphs already synced to DB to avoid duplicate PUT requests
  const syncedIdsRef = useRef<Set<string>>(new Set())

  // Auto-sync extracted paragraphs to DB: create empty summary records
  // for any newly detected paragraphs (including figures/tables) so that
  // the Overview tab can display them even before summaries are generated.
  useEffect(() => {
    if (loading) return
    if (error) return
    if (!docId) return
    if (!paragraphs.length) return

    const newParagraphs = paragraphs.filter(
      p =>
        !paragraphBlocksById.get(p.id)?.summary.hasRecord &&
        !syncedIdsRef.current.has(p.id)
    )

    if (newParagraphs.length === 0) return

    // Mark as synced before sending to prevent retries
    for (const para of newParagraphs) {
      syncedIdsRef.current.add(para.id)
    }

    // Batch upsert in parallel (fire-and-forget)
    for (const para of newParagraphs) {
      createEmptySummary({
        paragraphId: para.id,
      }).catch(error => {
        // Remove from synced set so it can be retried
        syncedIdsRef.current.delete(para.id)
        console.error(
          '[SchemaPanelCurrentFile] Failed to auto-sync entry:',
          para.id,
          error
        )
      })
    }
  }, [
    createEmptySummary,
    docId,
    error,
    loading,
    paragraphBlocksById,
    paragraphs,
  ])

  const handleEntryHover = (paragraphId: string | null) => {
    setHoveredParagraphId(paragraphId)
  }

  const handleInsertComposerParagraph = useCallback(
    (paragraphId: string, position: 'above' | 'below') => {
      const paragraph = paragraphs.find(p => p.id === paragraphId)
      if (!paragraph) return

      const insertedParagraph = insertComposerParagraphRelativeToSource(view, {
        anchorParagraphId: paragraph.id,
        anchorFrom: paragraph.from,
        anchorTo: paragraph.to,
        position,
      })

      createEmptySummary({
        paragraphId: insertedParagraph.id,
      }).catch(error => {
        console.error(
          '[SchemaPanelCurrentFile] Failed to create empty summary for inserted paragraph:',
          error
        )
      })
    },
    [createEmptySummary, paragraphs, view]
  )

  // Delete a normal entry (summary + editor paragraph block)
  const handleDeleteEntry = useCallback(
    async (paragraph: ExtractedParagraph) => {
      try {
        // 1. Delete summary from backend
        await deleteSummary(paragraph.id)
      } catch (error) {
        console.error(
          '[SchemaPanelCurrentFile] Failed to delete summary:',
          error
        )
      }

      // 2. Delete the complete composer paragraph block from the editor.
      // For marker-backed paragraphs this includes para_start/para_end block tags.
      const docLength = view.state.doc.length
      const docText = view.state.doc.toString()
      const composerParagraph = getComposerParagraphBlocks(view.state).find(
        block => block.id === paragraph.id
      )
      let deleteFrom: number
      let deleteTo: number
      let insert = ''

      if (composerParagraph) {
        const deletion = getComposerBlockDeletionChange(
          docText,
          composerParagraph.deleteFrom,
          composerParagraph.deleteTo
        )
        deleteFrom = deletion.from
        deleteTo = deletion.to
        insert = deletion.insert
      } else {
        deleteFrom = paragraph.from
        deleteTo = paragraph.to

        const isFirstParagraph = paragraphs[0]?.id === paragraph.id
        const isLastParagraph =
          paragraphs[paragraphs.length - 1]?.id === paragraph.id

        if (isFirstParagraph && !isLastParagraph) {
          const afterText = docText.substring(deleteTo)
          const trailingMatch = afterText.match(/^\n\n/)
          if (trailingMatch) {
            deleteTo += trailingMatch[0].length
          }
        } else if (!isFirstParagraph) {
          const beforeText = docText.substring(0, deleteFrom)
          const leadingMatch = beforeText.match(/\n\n$/)
          if (leadingMatch) {
            deleteFrom -= leadingMatch[0].length
          }
        }
      }

      // Clamp to document bounds
      deleteFrom = Math.max(0, deleteFrom)
      deleteTo = Math.min(docLength, deleteTo)

      view.dispatch({
        annotations: composerGeneratedSourceAnnotation.of(true),
        changes: {
          from: deleteFrom,
          to: deleteTo,
          insert,
        },
      })
    },
    [view, paragraphs, deleteSummary]
  )

  const measureParagraphAnchors = useCallback(() => {
    const container = containerRef.current
    if (!container) return

    view.requestMeasure({
      read: () => {
        if (containerPaddingTopRef.current === null) {
          const containerStyle = window.getComputedStyle(container)
          containerPaddingTopRef.current =
            parseFloat(containerStyle.paddingTop) || 0
        }
        const containerPaddingTop = containerPaddingTopRef.current
        const panelContentTop =
          container.parentElement?.getBoundingClientRect().top ??
          container.getBoundingClientRect().top
        const sourceScrollOffset =
          view.scrollDOM.getBoundingClientRect().top -
          panelContentTop -
          view.scrollDOM.scrollTop

        const viewportTop = view.scrollDOM.scrollTop - containerPaddingTop
        const viewportBottom = viewportTop + view.scrollDOM.clientHeight

        const anchors = new Map<string, number>()
        for (const paragraph of paragraphsRef.current) {
          const block = view.lineBlockAt(paragraph.from)
          anchors.set(paragraph.id, block.top - containerPaddingTop)
        }

        return {
          anchors,
          sourceScrollOffset,
          viewport: {
            top: viewportTop,
            bottom: viewportBottom,
            center: (viewportTop + viewportBottom) / 2,
          },
        }
      },
      write: measurement => {
        if (!measurement) return

        setAnchorTops(prev =>
          areNumberMapsEqual(prev, measurement.anchors)
            ? prev
            : measurement.anchors
        )
        setSourceScrollOffset(prev =>
          prev === measurement.sourceScrollOffset
            ? prev
            : measurement.sourceScrollOffset
        )
        setViewport(prev =>
          isViewportEqual(prev, measurement.viewport)
            ? prev
            : measurement.viewport
        )
      },
    })
  }, [view])

  const currentParagraphId = useMemo(() => {
    const cursorPos = editorSelection?.main.head
    if (cursorPos === undefined) {
      return null
    }

    for (const paragraph of paragraphs) {
      if (paragraph.from <= cursorPos && cursorPos <= paragraph.to) {
        return paragraph.id
      }
    }

    let nearestParagraphId: string | null = null
    let nearestDistance = Number.POSITIVE_INFINITY

    for (const paragraph of paragraphs) {
      const distance =
        cursorPos < paragraph.from
          ? paragraph.from - cursorPos
          : cursorPos - paragraph.to

      if (distance < nearestDistance) {
        nearestDistance = distance
        nearestParagraphId = paragraph.id
      }
    }

    return nearestParagraphId
  }, [editorSelection, paragraphs])

  const positionedEntries = useMemo(() => {
    const items = paragraphs.map(paragraph => ({
      id: paragraph.id,
      height: entryHeights.get(paragraph.id) ?? 0,
      anchorTop: anchorTops.get(paragraph.id),
    }))

    return positionSchemaItems({
      items,
      viewport,
      previousTops: previousTopsRef.current,
      currentParagraphId,
      hoveredParagraphId,
    })
  }, [
    paragraphs,
    entryHeights,
    anchorTops,
    viewport,
    currentParagraphId,
    hoveredParagraphId,
  ])

  const maximumTopReveal = useMemo(() => {
    let minimumTop = 0
    for (const top of positionedEntries.tops.values()) {
      minimumTop = Math.min(minimumTop, top)
    }
    return -minimumTop
  }, [positionedEntries.tops])

  const updateTopRevealOffset = useCallback((offset: number) => {
    topRevealOffsetRef.current = offset
    setTopRevealOffset(offset)
  }, [])

  useLayoutEffect(() => {
    previousTopsRef.current = positionedEntries.tops
  }, [positionedEntries.tops])

  const commitDisplayTops = useMemo(
    () =>
      debounce((tops: Map<string, number>) => {
        setDisplayTops(new Map(tops))
      }, 60),
    []
  )

  useEffect(() => {
    commitDisplayTops(positionedEntries.tops)

    return () => {
      commitDisplayTops.cancel()
    }
  }, [positionedEntries.tops, commitDisplayTops])

  useEffect(() => {
    if (topRevealOffsetRef.current > maximumTopReveal) {
      updateTopRevealOffset(maximumTopReveal)
    }
  }, [maximumTopReveal, updateTopRevealOffset])

  useEffect(() => {
    updateTopRevealOffset(0)
  }, [currentParagraphId, updateTopRevealOffset])

  useEffect(() => {
    const scrollDOM = view.scrollDOM
    const panelScrollTarget = containerRef.current?.parentElement

    // Preserve source-to-summary alignment during normal scrolling. At the
    // source editor's top boundary, continued upward scrolling temporarily
    // reveals summary cards whose collision-free layout extends above zero.
    const handleWheel = (event: WheelEvent) => {
      const deltaY = getWheelDeltaY(event, scrollDOM.clientHeight)
      if (deltaY === 0 || canNestedSummaryContentScroll(event, deltaY)) {
        return
      }

      const isPanelWheel =
        panelScrollTarget?.contains(event.target as Node) ?? false

      const currentOffset = topRevealOffsetRef.current

      if (deltaY < 0 && scrollDOM.scrollTop <= 0 && maximumTopReveal > 0) {
        event.preventDefault()
        updateTopRevealOffset(
          Math.min(maximumTopReveal, currentOffset - deltaY)
        )
        return
      }

      if (deltaY > 0 && currentOffset > 0) {
        event.preventDefault()
        const consumedDelta = Math.min(currentOffset, deltaY)
        updateTopRevealOffset(currentOffset - consumedDelta)

        const remainingDelta = deltaY - consumedDelta
        if (remainingDelta > 0) {
          scrollDOM.scrollTop += remainingDelta
        }
        return
      }

      if (isPanelWheel) {
        event.preventDefault()
        scrollDOM.scrollTop += deltaY
      }
    }

    scrollDOM.addEventListener('wheel', handleWheel, { passive: false })
    panelScrollTarget?.addEventListener('wheel', handleWheel, {
      passive: false,
    })
    return () => {
      scrollDOM.removeEventListener('wheel', handleWheel)
      panelScrollTarget?.removeEventListener('wheel', handleWheel)
    }
  }, [maximumTopReveal, paragraphOrderKey, updateTopRevealOffset, view])

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const resizeObserver = new ResizeObserver(entries => {
      setEntryHeights(prev => {
        let changed = false
        const next = new Map(prev)

        for (const entry of entries) {
          const element = entry.target as HTMLDivElement
          const paragraphId = element.dataset.paragraphId
          const height = getEntryOuterHeight(entry)

          if (!paragraphId || height <= 0 || next.get(paragraphId) === height) {
            continue
          }

          next.set(paragraphId, height)
          changed = true
        }

        return changed ? next : prev
      })
    })

    const entries = container.querySelectorAll('.schema-panel-entry')
    entries.forEach(entry => {
      resizeObserver.observe(entry)
    })

    return () => {
      resizeObserver.disconnect()
    }
  }, [paragraphOrderKey])

  useEffect(() => {
    measureParagraphAnchors()

    const handleScroll = () => {
      if (view.scrollDOM.scrollTop > 0 && topRevealOffsetRef.current > 0) {
        updateTopRevealOffset(0)
      }
      measureParagraphAnchors()
    }
    const handleGeometryChange = () => {
      measureParagraphAnchors()
    }

    view.scrollDOM.addEventListener('scroll', handleScroll)
    window.addEventListener('editor:geometry-change', handleGeometryChange)

    return () => {
      view.scrollDOM.removeEventListener('scroll', handleScroll)
      window.removeEventListener('editor:geometry-change', handleGeometryChange)
    }
  }, [measureParagraphAnchors, updateTopRevealOffset, view])

  useEffect(() => {
    measureParagraphAnchors()
  }, [measureParagraphAnchors, paragraphOrderKey])

  useEffect(() => {
    const paragraphIds = new Set(paragraphs.map(paragraph => paragraph.id))

    setAnchorTops(prev => {
      const next = new Map<string, number>()
      for (const [paragraphId, top] of prev) {
        if (paragraphIds.has(paragraphId)) {
          next.set(paragraphId, top)
        }
      }
      return areNumberMapsEqual(prev, next) ? prev : next
    })

    setEntryHeights(prev => {
      const next = new Map<string, number>()
      for (const [paragraphId, height] of prev) {
        if (paragraphIds.has(paragraphId)) {
          next.set(paragraphId, height)
        }
      }
      return areNumberMapsEqual(prev, next) ? prev : next
    })

    setDisplayTops(prev => {
      const next = new Map<string, number>()
      for (const [paragraphId, top] of prev) {
        if (paragraphIds.has(paragraphId)) {
          next.set(paragraphId, top)
        }
      }
      return areNumberMapsEqual(prev, next) ? prev : next
    })

    previousTopsRef.current = new Map(
      Array.from(previousTopsRef.current.entries()).filter(([paragraphId]) =>
        paragraphIds.has(paragraphId)
      )
    )
  }, [paragraphs])

  if (paragraphs.length === 0) {
    return <SchemaPanelEmptyState />
  }

  return (
    <div
      ref={containerRef}
      className="schema-panel-current-file"
      style={{
        minHeight: `${positionedEntries.totalHeight + topRevealOffset}px`,
        transform: `translateY(${sourceScrollOffset + topRevealOffset}px)`,
      }}
    >
      {paragraphs.map(paragraph => {
        const block = paragraphBlocksById.get(paragraph.id)
        const summary = block
          ? toSummaryView(block)
          : getSummaryByParagraphId(paragraph.id)

        return (
          <SchemaPanelEntry
            key={paragraph.id}
            paragraph={paragraph}
            summary={summary}
            view={view}
            top={displayTops.get(paragraph.id)}
            isActive={paragraph.id === currentParagraphId}
            allParagraphs={paragraphs}
            onHover={handleEntryHover}
            onInsertComposerParagraph={handleInsertComposerParagraph}
            onDeleteEntry={handleDeleteEntry}
          />
        )
      })}
    </div>
  )
}
