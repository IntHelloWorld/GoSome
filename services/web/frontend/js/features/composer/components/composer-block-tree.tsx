import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import MaterialIcon from '@/shared/components/material-icon'
import { useEditorManagerContext } from '@/features/ide-react/context/editor-manager-context'
import { ComposerBlockDragLayer } from './composer-block-drag-layer'
import { ComposerBlockNode } from './composer-block-node'
import type { ComposerBlock, ComposerDocument } from '../types/composer'
import type { BlockStats } from '../hooks/use-composer-document-state'

interface ComposerBlockTreeProps {
  document: ComposerDocument
  getOrderedChildren: (blockId: string) => ComposerBlock[]
  onUpdateBlock: (id: string, patch: Partial<ComposerBlock>) => void
  onMoveBlock: (
    draggedBlockId: string,
    targetBlockId: string,
    placement?: 'before' | 'after'
  ) => Promise<boolean>
  onDeleteBlock: (block: ComposerBlock) => void
}

interface DragState {
  sessionId: number
  blockId: string
  parentId: string | null
  targetBlockId: string | null
  placement: 'before' | 'after' | null
  initialCursor: { x: number; y: number } | null
}

interface PendingMoveState {
  blockKey: string
  parentId: string
  expectedChildKeys: string[]
}

function getBlockStableKey(block: ComposerBlock) {
  return block.paragraphId ?? block.sourceEntityId ?? block.id
}

function getReorderedKeys(
  childKeys: string[],
  draggedBlockKey: string,
  targetBlockKey: string,
  placement: 'before' | 'after'
) {
  const draggedIndex = childKeys.indexOf(draggedBlockKey)
  const targetIndex = childKeys.indexOf(targetBlockKey)

  if (draggedIndex === -1 || targetIndex === -1) {
    return null
  }

  const nextChildKeys = childKeys.filter(key => key !== draggedBlockKey)
  const filteredTargetIndex = nextChildKeys.indexOf(targetBlockKey)
  if (filteredTargetIndex === -1) {
    return null
  }

  const rawInsertIndex =
    placement === 'after' ? filteredTargetIndex + 1 : filteredTargetIndex
  const insertIndex = Math.min(rawInsertIndex, nextChildKeys.length)
  nextChildKeys.splice(insertIndex, 0, draggedBlockKey)

  return nextChildKeys
}

const STAT_ITEMS = [
  { key: 'synced', icon: 'check_circle', field: 'synced' as const },
  { key: 'text-unsynced', icon: 'arrow_back', field: 'textUnsynced' as const },
  { key: 'summary-unsynced', icon: 'arrow_forward', field: 'summaryUnsynced' as const },
  { key: 'empty', icon: 'radio_button_unchecked', field: 'empty' as const },
  { key: 'generating', icon: 'sync', field: 'generating' as const },
  { key: 'error', icon: 'error', field: 'errored' as const },
] as const

export const ComposerBlockStats: React.FC<{ stats: BlockStats }> = ({
  stats,
}) => {
  const { t } = useTranslation()

  return (
    <div className="composer-block-tree__stats">
      {STAT_ITEMS.map(({ key, icon, field }) => (
        <div
          key={key}
          className={`composer-block-tree__stat composer-block-tree__stat--${key}${stats[field] === 0 ? ' composer-block-tree__stat--zero' : ''}`}
          title={t(`schema_panel_status_${key}`)}
        >
          <MaterialIcon
            type={icon}
            className={`composer-block-tree__stat-icon${key === 'generating' && stats[field] > 0 ? ' fa-spin' : ''}`}
          />
          <span className="composer-block-tree__stat-count">{stats[field]}</span>
        </div>
      ))}
    </div>
  )
}

export const ComposerBlockTree: React.FC<ComposerBlockTreeProps> = ({
  document: composerDocument,
  getOrderedChildren,
  onUpdateBlock,
  onMoveBlock,
  onDeleteBlock,
}) => {
  const { openDocWithId } = useEditorManagerContext()
  const [dragState, setDragState] = useState<DragState | null>(null)
  const [pendingMoveState, setPendingMoveState] = useState<PendingMoveState | null>(
    null
  )
  const dragSessionIdRef = useRef(0)
  const dragStateRef = useRef<DragState | null>(null)
  const clearDragFrameRef = useRef<number | null>(null)

  useEffect(() => {
    dragStateRef.current = dragState
  }, [dragState])

  useEffect(() => {
    if (!pendingMoveState) {
      return
    }

    const currentChildKeys =
      (composerDocument.blocks[pendingMoveState.parentId]?.childIds ?? [])
        .map(childId => composerDocument.blocks[childId])
        .filter(Boolean)
        .map(getBlockStableKey)

    if (
      currentChildKeys.length === pendingMoveState.expectedChildKeys.length &&
      currentChildKeys.every(
        (childKey, index) =>
          childKey === pendingMoveState.expectedChildKeys[index]
      )
    ) {
      setPendingMoveState(null)
    }
  }, [composerDocument.blocks, pendingMoveState])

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

  const handleNavigateToSource = useCallback(
    (block: ComposerBlock) => {
      const link = block.sourceLinks[0]
      if (!link) return
      openDocWithId(link.docId, {
        gotoOffset: link.from ?? 0,
        keepCurrentView: true,
      })
    },
    [openDocWithId]
  )

  const handleDragStart = useCallback(
    (block: ComposerBlock, event: React.DragEvent<HTMLButtonElement>) => {
      if (block.type === 'document') {
        event.preventDefault()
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
        parentId: block.parentId,
        initialCursor: {
          x: event.clientX,
          y: event.clientY,
        },
        targetBlockId: null,
        placement: null,
      })
    },
    []
  )

  const handleDragOver = useCallback(
    (block: ComposerBlock, event: React.DragEvent<HTMLDivElement>) => {
      const currentDragState = dragStateRef.current
      if (!currentDragState) {
        return
      }

      if (
        currentDragState.blockId === block.id ||
        !currentDragState.parentId ||
        currentDragState.parentId !== block.parentId
      ) {
        return
      }

      event.preventDefault()

      const rect = event.currentTarget.getBoundingClientRect()
      const placement =
        event.clientY < rect.top + rect.height / 2 ? 'before' : 'after'

      setDragState(prev => {
        if (!prev) {
          return prev
        }

        if (prev.targetBlockId === block.id && prev.placement === placement) {
          return prev
        }

        return {
          ...prev,
          targetBlockId: block.id,
          placement,
        }
      })
    },
    []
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

      if (
        currentDragState.blockId === block.id ||
        !currentDragState.parentId ||
        currentDragState.parentId !== block.parentId
      ) {
        setDragState(null)
        return
      }

      event.preventDefault()

      const rect = event.currentTarget.getBoundingClientRect()
      const placement =
        event.clientY < rect.top + rect.height / 2 ? 'before' : 'after'

      const parent = composerDocument.blocks[currentDragState.parentId]
      const expectedChildKeys = parent
        ? getReorderedKeys(
            parent.childIds
              .map(childId => composerDocument.blocks[childId])
              .filter(Boolean)
              .map(getBlockStableKey),
            getBlockStableKey(composerDocument.blocks[currentDragState.blockId]),
            getBlockStableKey(block),
            placement
          )
        : null

      if (!currentDragState.parentId || !expectedChildKeys) {
        setDragState(current =>
          current?.sessionId === currentDragState.sessionId ? null : current
        )
        return
      }

      setPendingMoveState({
        blockKey: getBlockStableKey(composerDocument.blocks[currentDragState.blockId]),
        parentId: currentDragState.parentId,
        expectedChildKeys,
      })

      setDragState(current =>
        current?.sessionId === currentDragState.sessionId ? null : current
      )

      const didMove = await onMoveBlock(
        currentDragState.blockId,
        block.id,
        placement
      )

      if (!didMove) {
        setPendingMoveState(current =>
          current?.blockId === currentDragState.blockId ? null : current
        )
      }
    },
    [composerDocument.blocks, onMoveBlock]
  )

  const draggedBlock = useMemo(
    () =>
      dragState ? composerDocument.blocks[dragState.blockId] ?? null : null,
    [composerDocument.blocks, dragState]
  )

  const renderChildren = useCallback(
    (parentId: string, depth: number) => {
      const children = getOrderedChildren(parentId)
      return children.map(child => {
        const childKey = getBlockStableKey(child)
        const dropIndicator =
          dragState?.targetBlockId === child.id ? dragState.placement : null

        return (
          <React.Fragment key={childKey}>
            <ComposerBlockNode
              block={child}
              depth={depth}
              isDragSource={dragState?.blockId === child.id}
              isDropPendingSource={pendingMoveState?.blockKey === childKey}
              isDragActive={Boolean(dragState)}
              dropIndicator={dropIndicator}
              onUpdateBlock={onUpdateBlock}
              onDeleteBlock={onDeleteBlock}
              onNavigateToSource={handleNavigateToSource}
              onDragStart={handleDragStart}
              onDragEnter={handleDragEnter}
              onDragOver={handleDragOver}
              onDrop={handleDrop}
            />
            {child.childIds.length > 0 && renderChildren(child.id, depth + 1)}
          </React.Fragment>
        )
      })
    },
    [
      dragState,
      getOrderedChildren,
      handleDragOver,
      handleDragStart,
      handleDrop,
      handleNavigateToSource,
      onDeleteBlock,
      onUpdateBlock,
    ]
  )

  return (
    <div
      className={`composer-block-tree${dragState ? ' composer-block-tree--drag-active' : ''}`}
    >
      <ComposerBlockDragLayer
        block={draggedBlock}
        initialCursor={dragState?.initialCursor ?? null}
      />
      <div className="composer-block-tree__scroll">
        {renderChildren(composerDocument.rootId, 0)}
      </div>
    </div>
  )
}

export default React.memo(ComposerBlockTree)
