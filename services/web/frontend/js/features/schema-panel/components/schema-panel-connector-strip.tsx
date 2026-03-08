import React, { useEffect, useState, useRef, useMemo } from 'react'
import { useSchemaPanelConnector } from '../context/schema-panel-connector-context'
import { SchemaPanelConnectorLayer } from './schema-panel-connector-layer'
import type { ExtractedParagraph } from '../types/schema-summary'

interface SchemaPanelConnectorStripProps {
  view: any
  paragraphs: ExtractedParagraph[]
  hoveredParagraphId: string | null
}

export const SchemaPanelConnectorStrip: React.FC<SchemaPanelConnectorStripProps> = ({
  view,
  paragraphs,
  hoveredParagraphId,
}) => {
  const { entries } = useSchemaPanelConnector()
  const [bgColor, setBgColor] = useState('')
  const stripRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const updateBgColor = () => {
      const gutters = view?.dom?.querySelector('.cm-gutters')
      if (gutters) {
        const color = getComputedStyle(gutters).backgroundColor
        setBgColor(color)
      }
    }

    updateBgColor()

    const observer = new MutationObserver(updateBgColor)
    if (view?.dom) {
      observer.observe(view.dom, { attributes: true, subtree: true, attributeFilter: ['class', 'style'] })
    }

    return () => observer.disconnect()
  }, [view])

  // Merge paragraph positions with context UI state (entryRef)
  const connectorItems = useMemo(() => {
    return paragraphs
      .map(p => {
        const entry = entries.get(p.id)
        if (!entry?.isPositioned || !entry.entryRef) return null
        return {
          paragraphId: p.id,
          from: p.from,
          to: p.to,
          entryRef: entry.entryRef,
          isHovered: hoveredParagraphId === p.id,
        }
      })
      .filter(Boolean) as Array<{
        paragraphId: string
        from: number
        to: number
        entryRef: React.RefObject<HTMLDivElement>
        isHovered: boolean
      }>
  }, [paragraphs, entries, hoveredParagraphId])

  return (
    <div
      ref={stripRef}
      className="schema-panel-connector-strip"
      style={bgColor ? { backgroundColor: bgColor } : undefined}
    >
      {connectorItems.map(item => (
        <SchemaPanelConnectorLayer
          key={item.paragraphId}
          paragraphId={item.paragraphId}
          from={item.from}
          to={item.to}
          isHovered={item.isHovered}
          view={view}
          entryRef={item.entryRef}
          stripRef={stripRef}
        />
      ))}
    </div>
  )
}
