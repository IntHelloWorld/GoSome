import React, { useEffect, useState, useRef, RefObject } from 'react'
import { EditorView } from '@codemirror/view'
import type { ConnectorEntry } from '../context/schema-panel-connector-context'
import useEventListener from '@/shared/hooks/use-event-listener'

interface SchemaPanelConnectorLayerProps {
  entry: ConnectorEntry
  view: EditorView
  entryRef: React.RefObject<HTMLDivElement>
  stripRef: RefObject<HTMLDivElement>
}

export const SchemaPanelConnectorLayer: React.FC<SchemaPanelConnectorLayerProps> = ({
  entry,
  view,
  entryRef,
  stripRef,
}) => {
  const [svgTop, setSvgTop] = useState(0)
  const [svgHeight, setSvgHeight] = useState(100)
  const [curvePath, setCurvePath] = useState('')
  const [rangeTop, setRangeTop] = useState(0)
  const [rangeHeight, setRangeHeight] = useState(0)
  const [visible, setVisible] = useState(false)

  const updateConnector = React.useCallback(() => {
    const entryElement = entryRef.current
    const stripElement = stripRef.current
    if (!entryElement || !stripElement) {
      return
    }

    const fromPos = view.coordsAtPos(entry.from)
    const toPos = view.coordsAtPos(entry.to)
    if (!fromPos || !toPos) {
      setVisible(false)
      return
    }

    const stripRect = stripElement.getBoundingClientRect()
    const entryRect = entryElement.getBoundingClientRect()

    // SVG position: align with entry top
    const svgTopInStrip = entryRect.top - stripRect.top
    const entryHeight = entryRect.height

    // Calculate paragraph range relative to entry
    const paragraphTop = fromPos.top - entryRect.top
    const paragraphBottom = toPos.bottom - entryRect.top
    const paragraphMiddle = (paragraphTop + paragraphBottom) / 2

    // Calculate SVG bounds to cover both entry and paragraph range
    const minY = Math.min(0, paragraphTop)
    const maxY = Math.max(entryHeight, paragraphBottom)
    const calculatedHeight = maxY - minY
    const yOffset = -minY

    // Entry middle Y (adjusted for SVG offset)
    const entryMiddleY = entryHeight / 2 + yOffset

    // Paragraph positions (adjusted for SVG offset)
    const adjustedParagraphTop = paragraphTop + yOffset
    const adjustedParagraphBottom = paragraphBottom + yOffset
    const adjustedParagraphMiddle = paragraphMiddle + yOffset

    // Bezier curve: from entry left to strip right edge at paragraph center
    // Control points create a smooth S-curve
    const stripCenter = 11
    const stripRight = 20
    const curvePath = `M 0 ${entryMiddleY} C ${stripCenter} ${entryMiddleY}, ${stripCenter} ${adjustedParagraphMiddle}, ${stripRight} ${adjustedParagraphMiddle}`

    // Range highlight bar position and height
    const highlightBarTop = adjustedParagraphTop
    const highlightBarHeight = adjustedParagraphBottom - adjustedParagraphTop

    setSvgTop(svgTopInStrip + minY)
    setSvgHeight(calculatedHeight)
    setCurvePath(curvePath)
    setRangeTop(highlightBarTop)
    setRangeHeight(highlightBarHeight)
    setVisible(true)
  }, [entry.from, entry.to, entry.paragraphId, view, entryRef, stripRef])

  useEffect(() => {
    updateConnector()

    // Use requestAnimationFrame to ensure layout is stable
    // Run a few frames to catch any layout shifts during initial render
    let frameCount = 0
    const maxFrames = 5
    const checkLayout = () => {
      updateConnector()
      frameCount++
      if (frameCount < maxFrames) {
        requestAnimationFrame(checkLayout)
      }
    }
    const rafId = requestAnimationFrame(checkLayout)

    return () => cancelAnimationFrame(rafId)
  }, [updateConnector])

  useEffect(() => {
    const handleScroll = () => updateConnector()
    view.scrollDOM.addEventListener('scroll', handleScroll)
    return () => view.scrollDOM.removeEventListener('scroll', handleScroll)
  }, [view, updateConnector])

  useEventListener('schema-panel:position', updateConnector)
  useEventListener('editor:geometry-change', updateConnector)

  // Same color for curve and range bar
  const color = entry.isHovered ? '#098842' : '#999'
  const opacity = entry.isHovered ? 1 : 0.6
  const curveWidth = entry.isHovered ? 2 : 1
  const barWidth = entry.isHovered ? 3 : 2
  const barX = entry.isHovered ? 18 : 19

  if (!visible) return null

  return (
    <svg
      className="schema-panel-entry-connector-svg"
      width="22"
      height={svgHeight}
      style={{
        position: 'absolute',
        top: svgTop,
        left: 0,
        overflow: 'visible',
      }}
    >
      {/* Range highlight bar */}
      <rect
        x={barX}
        y={rangeTop}
        width={barWidth}
        height={rangeHeight}
        fill={color}
        opacity={opacity}
        rx={1}
      />
      {/* Bezier curve */}
      <path
        d={curvePath}
        stroke={color}
        strokeWidth={curveWidth}
        fill="none"
        strokeLinecap="round"
        opacity={opacity}
      />
    </svg>
  )
}
