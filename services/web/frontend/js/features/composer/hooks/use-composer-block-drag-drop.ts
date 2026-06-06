import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type React from 'react'
import {
  isComposerFileBlock,
  isComposerRootBlock,
  isComposerSectionBlock,
  type ComposerBlock,
  type ComposerDocument,
} from '../types/composer'
import {
  canMoveBlock,
  type ComposerBlockMoveSlot,
} from '../utils/composer-block-move'

interface ComposerBlockDragDropOptions {
  document: ComposerDocument
  moveDisabled?: boolean
  onMoveBlocked?: () => void
  onMoveBlock: (
    draggedBlockId: string,
    targetBlockId: string,
    slot?: ComposerBlockMoveSlot
  ) => Promise<boolean>
}

interface DragState {
  sessionId: number
  blockId: string
  targetBlockId: string | null
  slot: ComposerBlockMoveSlot | null
  initialCursor: { x: number; y: number } | null
}

function canTargetAcceptFirstChild(block: ComposerBlock) {
  return isComposerFileBlock(block) || isComposerSectionBlock(block)
}

export function useComposerBlockDragDrop({
  document,
  moveDisabled = false,
  onMoveBlocked,
  onMoveBlock,
}: ComposerBlockDragDropOptions) {
  const [dragState, setDragState] = useState<DragState | null>(null)
  const dragSessionIdRef = useRef(0)
  const dragStateRef = useRef<DragState | null>(null)
  const clearDragFrameRef = useRef<number | null>(null)

  useEffect(() => {
    dragStateRef.current = dragState
  }, [dragState])

  useEffect(() => {
    if (!dragState) {
      return
    }

    const sessionId = dragState.sessionId

    const clearDragState = () => {
      if (dragSessionIdRef.current !== sessionId) {
        return
      }

      setDragState(current =>
        current?.sessionId === sessionId ? null : current
      )
    }

    const handleWindowDrop = () => {
      if (clearDragFrameRef.current !== null) {
        window.cancelAnimationFrame(clearDragFrameRef.current)
      }

      clearDragFrameRef.current = window.requestAnimationFrame(() => {
        clearDragFrameRef.current = null
        clearDragState()
      })
    }

    window.addEventListener('drop', handleWindowDrop)
    window.addEventListener('dragend', handleWindowDrop)

    return () => {
      window.removeEventListener('drop', handleWindowDrop)
      window.removeEventListener('dragend', handleWindowDrop)
      if (clearDragFrameRef.current !== null) {
        window.cancelAnimationFrame(clearDragFrameRef.current)
        clearDragFrameRef.current = null
      }
    }
  }, [dragState])

  const getDropSlot = useCallback(
    (
      block: ComposerBlock,
      element: HTMLDivElement,
      clientX: number,
      clientY: number
    ) => {
      const rect = element.getBoundingClientRect()
      if (!canTargetAcceptFirstChild(block)) {
        return clientY < rect.top + rect.height / 2
          ? 'before-sibling'
          : 'after-sibling'
      }

      const paddingLeft = Number.parseFloat(
        window.getComputedStyle(element).paddingLeft || '0'
      )
      const firstChildThreshold = rect.left + paddingLeft + 12

      if (clientX >= firstChildThreshold) {
        return 'first-child'
      }

      return clientY < rect.top + rect.height / 2
        ? 'before-sibling'
        : 'after-sibling'
    },
    []
  )

  const getFallbackSlots = useCallback((preferredSlot: ComposerBlockMoveSlot) => {
    if (preferredSlot === 'first-child') {
      return ['after-sibling', 'before-sibling'] as const
    }

    return preferredSlot === 'before-sibling'
      ? (['after-sibling', 'first-child'] as const)
      : (['before-sibling', 'first-child'] as const)
  }, [])

  const resolveDropSlot = useCallback(
    (
      draggedBlock: ComposerBlock,
      targetBlock: ComposerBlock,
      element: HTMLDivElement,
      clientX: number,
      clientY: number
    ) => {
      const preferredSlot = getDropSlot(targetBlock, element, clientX, clientY)
      if (canMoveBlock(document, draggedBlock, targetBlock, preferredSlot)) {
        return preferredSlot
      }

      for (const fallbackSlot of getFallbackSlots(preferredSlot)) {
        if (canMoveBlock(document, draggedBlock, targetBlock, fallbackSlot)) {
          return fallbackSlot
        }
      }

      return null
    },
    [document, getDropSlot, getFallbackSlots]
  )

  const clearInvalidDropTarget = useCallback((sessionId: number) => {
    setDragState(prev => {
      if (
        !prev ||
        prev.sessionId !== sessionId ||
        (!prev.targetBlockId && !prev.slot)
      ) {
        return prev
      }

      return {
        ...prev,
        targetBlockId: null,
        slot: null,
      }
    })
  }, [])

  const handleDragStart = useCallback(
    (block: ComposerBlock, event: React.DragEvent<HTMLButtonElement>) => {
      if (isComposerRootBlock(block) || moveDisabled) {
        event.preventDefault()
        setDragState(null)
        if (moveDisabled) {
          onMoveBlocked?.()
        }
        return
      }

      const activeElement = window.document.activeElement
      if (
        activeElement instanceof HTMLInputElement ||
        activeElement instanceof HTMLTextAreaElement
      ) {
        activeElement.blur()
      }

      if (clearDragFrameRef.current !== null) {
        window.cancelAnimationFrame(clearDragFrameRef.current)
        clearDragFrameRef.current = null
      }

      const transparentPreview = window.document.createElement('canvas')
      transparentPreview.width = 1
      transparentPreview.height = 1

      event.dataTransfer.effectAllowed = 'move'
      event.dataTransfer.setData('text/plain', block.id)
      event.dataTransfer.setDragImage(transparentPreview, 0, 0)

      dragSessionIdRef.current += 1
      setDragState({
        sessionId: dragSessionIdRef.current,
        blockId: block.id,
        initialCursor: {
          x: event.clientX,
          y: event.clientY,
        },
        targetBlockId: null,
        slot: null,
      })
    },
    [moveDisabled, onMoveBlocked]
  )

  const handleDragOver = useCallback(
    (block: ComposerBlock, event: React.DragEvent<HTMLDivElement>) => {
      const currentDragState = dragStateRef.current
      if (!currentDragState) {
        return
      }

      const draggedBlock = document.blocks[currentDragState.blockId]
      if (!draggedBlock) {
        clearInvalidDropTarget(currentDragState.sessionId)
        return
      }

      const slot = resolveDropSlot(
        draggedBlock,
        block,
        event.currentTarget,
        event.clientX,
        event.clientY
      )

      if (!slot) {
        clearInvalidDropTarget(currentDragState.sessionId)
        return
      }

      event.preventDefault()

      setDragState(prev => {
        if (!prev) {
          return prev
        }

        if (prev.targetBlockId === block.id && prev.slot === slot) {
          return prev
        }

        return {
          ...prev,
          targetBlockId: block.id,
          slot,
        }
      })
    },
    [clearInvalidDropTarget, document, resolveDropSlot]
  )

  const handleDragEnter = useCallback(
    (block: ComposerBlock, event: React.DragEvent<HTMLDivElement>) => {
      handleDragOver(block, event)
    },
    [handleDragOver]
  )

  const handleDrop = useCallback(
    async (block: ComposerBlock, event: React.DragEvent<HTMLDivElement>) => {
      const currentDragState = dragStateRef.current
      if (!currentDragState) {
        return
      }

      const draggedBlock = document.blocks[currentDragState.blockId]

      if (!draggedBlock) {
        setDragState(null)
        return
      }

      const slot = resolveDropSlot(
        draggedBlock,
        block,
        event.currentTarget,
        event.clientX,
        event.clientY
      )

      if (!slot) {
        setDragState(null)
        return
      }

      event.preventDefault()

      setDragState(current =>
        current?.sessionId === currentDragState.sessionId ? null : current
      )

      await onMoveBlock(currentDragState.blockId, block.id, slot)
    },
    [document, onMoveBlock, resolveDropSlot]
  )

  const draggedBlock = useMemo(
    () => (dragState ? document.blocks[dragState.blockId] ?? null : null),
    [document.blocks, dragState]
  )

  return {
    dragState,
    draggedBlock,
    handleDragStart,
    handleDragEnter,
    handleDragOver,
    handleDrop,
  }
}
