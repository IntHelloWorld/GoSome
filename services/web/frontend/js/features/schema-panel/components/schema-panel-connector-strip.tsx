import React, { useEffect, useState, useRef } from 'react'
import { useSchemaPanelConnector } from '../context/schema-panel-connector-context'
import { SchemaPanelConnectorLayer } from './schema-panel-connector-layer'
import useEventListener from '@/shared/hooks/use-event-listener'

interface SchemaPanelConnectorStripProps {
  view: any
}

export const SchemaPanelConnectorStrip: React.FC<SchemaPanelConnectorStripProps> = ({ view }) => {
  const { entries } = useSchemaPanelConnector()
  const [bgColor, setBgColor] = useState('')
  const [, forceUpdate] = useState(0)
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

  useEventListener('schema-panel:position', () => {
    forceUpdate(n => n + 1)
  })

  useEffect(() => {
    forceUpdate(n => n + 1)
  }, [entries, entries.size])

  const entriesArray = Array.from(entries.values())
  const positionedEntries = entriesArray.filter(entry => entry.isPositioned && entry.entryRef)

  return (
    <div
      ref={stripRef}
      className="schema-panel-connector-strip"
      style={bgColor ? { backgroundColor: bgColor } : undefined}
    >
      {positionedEntries.map(entry => (
        <SchemaPanelConnectorLayer
          key={entry.paragraphId}
          entry={entry}
          view={view}
          entryRef={entry.entryRef!}
          stripRef={stripRef}
        />
      ))}
    </div>
  )
}
