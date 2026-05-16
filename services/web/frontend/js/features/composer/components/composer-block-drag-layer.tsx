import React, { useEffect, useRef, useState } from 'react'
import MaterialIcon from '@/shared/components/material-icon'
import {
  COMPOSER_BLOCK_TYPE,
  isComposerCaptionBlock,
  isComposerFileBlock,
  isComposerSectionBlock,
  type ComposerBlock,
} from '../types/composer'
import { getComposerBlockIcon } from '../utils/composer-block-icons'

function getDisplayText(block: ComposerBlock): string {
  if (isComposerFileBlock(block)) {
    return block.title || block.content || 'Untitled File'
  }
  if (isComposerSectionBlock(block)) {
    return block.title || 'Untitled Section'
  }
  if (block.type === COMPOSER_BLOCK_TYPE.PARAGRAPH) {
    return block.summary.text || ''
  }
  if (isComposerCaptionBlock(block)) {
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

  const icon = getComposerBlockIcon(block.type)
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
