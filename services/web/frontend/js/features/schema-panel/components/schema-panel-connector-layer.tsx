import React, { useEffect, useRef, RefObject } from 'react'
import { EditorView } from '@codemirror/view'
import useEventListener from '@/shared/hooks/use-event-listener'

interface SchemaPanelConnectorLayerProps {
  paragraphId: string
  from: number
  to: number
  isHovered: boolean
  view: EditorView
  entryRef: React.RefObject<HTMLDivElement>
  stripRef: RefObject<HTMLDivElement>
}

export const SchemaPanelConnectorLayer: React.FC<SchemaPanelConnectorLayerProps> = ({
  paragraphId,
  from,
  to,
  isHovered,
  view,
  entryRef,
  stripRef,
}) => {
  const svgRef = useRef<SVGSVGElement>(null)
  const pathRef = useRef<SVGPathElement>(null)
  const rectRef = useRef<SVGRectElement>(null)

  // Latest props in refs for RAF callback access
  const propsRef = useRef({ from, to })
  propsRef.current = { from, to }

  const updateConnector = React.useCallback(() => {
    const entryElement = entryRef.current
    const stripElement = stripRef.current
    const svgEl = svgRef.current
    if (!entryElement || !stripElement || !svgEl) return

    const { from: curFrom, to: curTo } = propsRef.current

    // Clamp positions to current document length to handle stale extraction data
    const docLen = view.state.doc.length
    const clampedFrom = Math.min(curFrom, docLen)
    const clampedTo = Math.min(curTo, docLen)
    if (clampedFrom >= clampedTo) {
      svgEl.style.display = 'none'
      return
    }

    const fromPos = view.coordsAtPos(clampedFrom)
    const toPos = view.coordsAtPos(clampedTo)
    if (!fromPos || !toPos) {
      svgEl.style.display = 'none'
      return
    }

    const stripRect = stripElement.getBoundingClientRect()
    const entryRect = entryElement.getBoundingClientRect()

    const svgTopInStrip = entryRect.top - stripRect.top
    const entryHeight = entryRect.height

    const paragraphTop = fromPos.top - entryRect.top
    const paragraphBottom = toPos.bottom - entryRect.top
    const paragraphMiddle = (paragraphTop + paragraphBottom) / 2

    const minY = Math.min(0, paragraphTop)
    const maxY = Math.max(entryHeight, paragraphBottom)
    const calculatedHeight = maxY - minY
    const yOffset = -minY

    const entryMiddleY = entryHeight / 2 + yOffset
    const adjustedParagraphTop = paragraphTop + yOffset
    const adjustedParagraphBottom = paragraphBottom + yOffset
    const adjustedParagraphMiddle = paragraphMiddle + yOffset

    const stripCenter = 11
    const stripRight = 20
    const newCurvePath = `M 0 ${entryMiddleY} C ${stripCenter} ${entryMiddleY}, ${stripCenter} ${adjustedParagraphMiddle}, ${stripRight} ${adjustedParagraphMiddle}`

    const highlightBarTop = adjustedParagraphTop
    const highlightBarHeight = adjustedParagraphBottom - adjustedParagraphTop

    // Direct DOM manipulation — no React re-renders
    svgEl.style.display = ''
    svgEl.style.top = `${svgTopInStrip + minY}px`
    svgEl.setAttribute('height', String(calculatedHeight))

    if (pathRef.current) {
      pathRef.current.setAttribute('d', newCurvePath)
    }
    if (rectRef.current) {
      rectRef.current.setAttribute('y', String(highlightBarTop))
      rectRef.current.setAttribute('height', String(highlightBarHeight))
    }
  }, [view, entryRef, stripRef])

  // --- Single RAF-based update scheduler ---
  const rafRef = useRef<number>(0)
  const scheduleUpdate = React.useCallback(() => {
    if (rafRef.current) return // Already scheduled
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = 0
      updateConnector()
    })
  }, [updateConnector])

  // Re-run when from/to change (position mapped or full re-extract)
  useEffect(() => {
    updateConnector()
  }, [from, to, updateConnector])

  // ResizeObserver replaces the 5-frame polling hack
  useEffect(() => {
    const entry = entryRef.current
    if (!entry) return
    const ro = new ResizeObserver(scheduleUpdate)
    ro.observe(entry)
    return () => {
      ro.disconnect()
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
    }
  }, [scheduleUpdate, entryRef])

  // Scroll listener
  useEffect(() => {
    view.scrollDOM.addEventListener('scroll', scheduleUpdate)
    return () => view.scrollDOM.removeEventListener('scroll', scheduleUpdate)
  }, [view, scheduleUpdate])

  // Other event sources — all funnel into scheduleUpdate
  useEventListener('schema-panel:position', scheduleUpdate)
  useEventListener('editor:geometry-change', scheduleUpdate)

  const color = isHovered ? '#098842' : '#999'
  const opacity = isHovered ? 1 : 0.6
  const curveWidth = isHovered ? 2 : 1
  const barWidth = isHovered ? 3 : 2
  const barX = isHovered ? 18 : 19

  return (
    <svg
      ref={svgRef}
      className="schema-panel-entry-connector-svg"
      width="22"
      height="100"
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        overflow: 'visible',
        display: 'none',
      }}
    >
      {/* Range highlight bar */}
      <rect
        ref={rectRef}
        x={barX}
        y={0}
        width={barWidth}
        height={0}
        fill={color}
        opacity={opacity}
        rx={1}
      />
      {/* Bezier curve */}
      <path
        ref={pathRef}
        d=""
        stroke={color}
        strokeWidth={curveWidth}
        fill="none"
        strokeLinecap="round"
        opacity={opacity}
      />
    </svg>
  )
}
