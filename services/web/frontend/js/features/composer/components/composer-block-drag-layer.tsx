import React, { useEffect, useRef, useState } from 'react'
import MaterialIcon from '@/shared/components/material-icon'
import type { ComposerBlock } from '../types/composer'

const TYPE_ICON: Record<string, string> = {
  file: 'description',
  section: 'article',
  subsection: 'segment',
  subsubsection: 'subject',
  paragraph: 'notes',
  figure: 'image',
  table: 'table_chart',
}

function getDisplayText(block: ComposerBlock): string {
  if (block.type === 'file') {
    return block.title || block.content || 'Untitled File'
  }
  if (
    block.type === 'section' ||
    block.type === 'subsection' ||
    block.type === 'subsubsection'
  ) {
    return block.title || 'Untitled Section'
  }
  if (block.type === 'paragraph') {
    return block.summary.text || ''
  }
  if (block.type === 'figure' || block.type === 'table') {
    return block.caption || block.summary.text || ''
  }
  return ''
}

interface ComposerBlockDragLayerProps {
  block: ComposerBlock | null
  initialCursor: { x: number; y: number } | null
}

export function ComposerBlockDragLayer({
  block,
  initialCursor,
}: ComposerBlockDragLayerProps) {
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(
    initialCursor
  )
  const frameRef = useRef<number | null>(null)
  const latestCursorRef = useRef<{ x: number; y: number } | null>(initialCursor)

  useEffect(() => {
    setCursor(initialCursor)
    latestCursorRef.current = initialCursor
  }, [initialCursor])

  useEffect(() => {
    if (!block) {
      return
    }

    const flushCursor = () => {
      frameRef.current = null
      setCursor(latestCursorRef.current)
    }

    const handleWindowDragOver = (event: DragEvent) => {
      latestCursorRef.current = {
        x: event.clientX,
        y: event.clientY,
      }

      if (frameRef.current === null) {
        frameRef.current = window.requestAnimationFrame(flushCursor)
      }
    }

    window.addEventListener('dragover', handleWindowDragOver)

    return () => {
      window.removeEventListener('dragover', handleWindowDragOver)
      if (frameRef.current !== null) {
        window.cancelAnimationFrame(frameRef.current)
        frameRef.current = null
      }
    }
  }, [block])

  if (!block || !cursor) {
    return null
  }

  const icon = TYPE_ICON[block.type] || 'notes'
  const displayText = getDisplayText(block).trim()

  return (
    <div className="composer-block-drag-layer">
      <div
        className="composer-block-drag-preview"
        style={{
          transform: `translate(${cursor.x + 14}px, ${cursor.y + 10}px)`,
        }}
      >
        <span className="composer-block-drag-preview__icon">
          <MaterialIcon type={icon} />
        </span>
        <span
          className={`composer-block-drag-preview__text${displayText ? '' : ' composer-block-drag-preview__text--empty'}`}
        >
          {displayText}
        </span>
      </div>
    </div>
  )
}

export default ComposerBlockDragLayer
