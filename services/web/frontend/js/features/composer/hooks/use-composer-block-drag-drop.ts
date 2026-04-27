import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type React from 'react'
import type { ComposerBlock, ComposerDocument } from '../types/composer'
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

interface PendingMoveState {
  blockId: string
  parentId: string | null
  order: number
  blockType: ComposerBlock['type']
  identityKind: ComposerBlock['identity']['kind']
  identityId: string
}

function canTargetAcceptFirstChild(block: ComposerBlock) {
  return (
    block.type === 'file' ||
    block.type === 'section' ||
    block.type === 'subsection'
  )
}

function isPendingMoveBlock(
  block: ComposerBlock,
  pendingMoveState: PendingMoveState | null
) {
  if (!pendingMoveState) {
    return false
  }

  return (
    block.id === pendingMoveState.blockId ||
    (block.type === pendingMoveState.blockType &&
      block.identity.kind === pendingMoveState.identityKind &&
      block.identity.id === pendingMoveState.identityId)
  )
}

function getPendingMoveState(block: ComposerBlock): PendingMoveState {
  return {
    blockId: block.id,
    parentId: block.parentId ?? null,
    order: block.order ?? 0,
    blockType: block.type,
    identityKind: block.identity.kind,
    identityId: block.identity.id,
  }
}

export function useComposerBlockDragDrop({
  document,
  moveDisabled = false,
  onMoveBlocked,
  onMoveBlock,
}: ComposerBlockDragDropOptions) {
  const [dragState, setDragState] = useState<DragState | null>(null)
  const [pendingMoveState, setPendingMoveState] =
    useState<PendingMoveState | null>(null)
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
    (block: ComposerBlock, element: HTMLDivElement, clientX: number) => {
      if (!canTargetAcceptFirstChild(block)) {
        return 'after-sibling' as const
      }

      const rect = element.getBoundingClientRect()
      const paddingLeft = Number.parseFloat(
        window.getComputedStyle(element).paddingLeft || '0'
      )
      const firstChildThreshold = rect.left + paddingLeft + 12

      return clientX >= firstChildThreshold ? 'first-child' : 'after-sibling'
    },
    []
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
      if (block.type === 'document' || moveDisabled) {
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
      const slot = getDropSlot(block, event.currentTarget, event.clientX)
      const isAllowed = canMoveBlock(document, draggedBlock, block, slot)

      if (!isAllowed) {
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
    [clearInvalidDropTarget, document, getDropSlot]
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
      const slot = getDropSlot(block, event.currentTarget, event.clientX)

      if (!draggedBlock) {
        setDragState(null)
        return
      }

      const isAllowed = canMoveBlock(document, draggedBlock, block, slot)

      if (!isAllowed) {
        setDragState(null)
        return
      }

      event.preventDefault()

      setPendingMoveState(getPendingMoveState(draggedBlock))

      setDragState(current =>
        current?.sessionId === currentDragState.sessionId ? null : current
      )

      try {
        await onMoveBlock(currentDragState.blockId, block.id, slot)
      } finally {
        setPendingMoveState(current =>
          current?.blockId === currentDragState.blockId ? null : current
        )
      }
    },
    [document, getDropSlot, onMoveBlock]
  )

  const handleRootDragOver = useCallback(
    (event: React.DragEvent<HTMLDivElement>) => {
      const currentDragState = dragStateRef.current
      if (!currentDragState) {
        return
      }

      const draggedBlock = document.blocks[currentDragState.blockId]
      const rootBlock = document.blocks[document.rootId]
      if (!draggedBlock) {
        setDragState(null)
        return
      }

      if (!canMoveBlock(document, draggedBlock, rootBlock, 'first-child')) {
        clearInvalidDropTarget(currentDragState.sessionId)
        return
      }

      event.preventDefault()

      setDragState(prev =>
        prev
          ? {
              ...prev,
              targetBlockId: rootBlock.id,
              slot: 'first-child',
            }
          : prev
      )
    },
    [clearInvalidDropTarget, document]
  )

  const handleRootDrop = useCallback(
    async (event: React.DragEvent<HTMLDivElement>) => {
      const currentDragState = dragStateRef.current
      if (!currentDragState) {
        return
      }

      const draggedBlock = document.blocks[currentDragState.blockId]
      const rootBlock = document.blocks[document.rootId]
      if (
        !draggedBlock ||
        !canMoveBlock(document, draggedBlock, rootBlock, 'first-child')
      ) {
        setDragState(null)
        return
      }

      event.preventDefault()
      setPendingMoveState(getPendingMoveState(draggedBlock))
      setDragState(current =>
        current?.sessionId === currentDragState.sessionId ? null : current
      )

      try {
        await onMoveBlock(currentDragState.blockId, rootBlock.id, 'first-child')
      } finally {
        setPendingMoveState(current =>
          current?.blockId === currentDragState.blockId ? null : current
        )
      }
    },
    [document, onMoveBlock]
  )

  const draggedBlock = useMemo(
    () => (dragState ? document.blocks[dragState.blockId] ?? null : null),
    [document.blocks, dragState]
  )

  return {
    dragState,
    draggedBlock,
    getIsPendingMoveBlock: (block: ComposerBlock) =>
      isPendingMoveBlock(block, pendingMoveState),
    handleDragStart,
    handleDragEnter,
    handleDragOver,
    handleDrop,
    handleRootDragOver,
    handleRootDrop,
  }
}
