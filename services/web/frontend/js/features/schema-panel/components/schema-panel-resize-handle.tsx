import React, { useEffect, useState } from 'react'
import { useSchemaPanelWidth } from '../context/schema-panel-width-context'
import { useSchemaPanelStyles } from '../hooks/use-schema-panel-styles'

export const SchemaPanelResizeHandle: React.FC = () => {
  const { panelWidth, setPanelWidth } = useSchemaPanelWidth()
  const [isDragging, setIsDragging] = useState(false)
  const styles = useSchemaPanelStyles()

  useEffect(() => {
    if (!isDragging) return

    const handleMouseMove = (e: MouseEvent) => {
      const newWidth = Math.max(200, Math.min(600, e.clientX))
      setPanelWidth(newWidth)
    }

    const handleMouseUp = () => {
      setIsDragging(false)
    }

    document.addEventListener('mousemove', handleMouseMove)
    document.addEventListener('mouseup', handleMouseUp)

    return () => {
      document.removeEventListener('mousemove', handleMouseMove)
      document.removeEventListener('mouseup', handleMouseUp)
    }
  }, [isDragging, setPanelWidth])

  const handleMouseDown = () => {
    setIsDragging(true)
  }

  return (
    <div
      className={`schema-panel-resize-handle ${isDragging ? 'schema-panel-resize-handle--dragging' : ''}`}
      onMouseDown={handleMouseDown}
    />
  )
}
