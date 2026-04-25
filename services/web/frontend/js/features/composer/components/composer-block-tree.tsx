import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import MaterialIcon from '@/shared/components/material-icon'
import { useEditorManagerContext } from '@/features/ide-react/context/editor-manager-context'
import { useEditorPropertiesContext } from '@/features/ide-react/context/editor-properties-context'
import useSchemaPanelLayout from '@/features/schema-panel/hooks/use-schema-panel-layout'
import { useSchemaPanelView } from '@/features/schema-panel/context/schema-panel-view-context'
import { ComposerBlockDragLayer } from './composer-block-drag-layer'
import { ComposerBlockNode } from './composer-block-node'
import type { ComposerBlock, ComposerDocument } from '../types/composer'
import type { BlockStats } from '../hooks/use-composer-document-state'
import {
  canDragBlock,
  canMoveBlock,
  type ComposerBlockMoveSlot,
} from '../utils/composer-block-move'

interface ComposerBlockTreeProps {
  document: ComposerDocument
  getOrderedChildren: (blockId: string) => ComposerBlock[]
  onUpdateBlock: (id: string, patch: Partial<ComposerBlock>) => void
  onMoveBlock: (
    draggedBlockId: string,
    targetBlockId: string,
    slot?: ComposerBlockMoveSlot
  ) => Promise<boolean>
  moveDisabled?: boolean
  onMoveBlocked?: () => void
  onDeleteBlock: (block: ComposerBlock) => void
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

const STAT_ITEMS = [
  { key: 'synced', icon: 'check_circle', field: 'synced' as const },
  { key: 'text-unsynced', icon: 'arrow_back', field: 'textUnsynced' as const },
  { key: 'summary-unsynced', icon: 'arrow_forward', field: 'summaryUnsynced' as const },
  { key: 'empty', icon: 'radio_button_unchecked', field: 'empty' as const },
  { key: 'generating', icon: 'sync', field: 'generating' as const },
  { key: 'error', icon: 'error', field: 'errored' as const },
] as const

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
  moveDisabled = false,
  onMoveBlocked,
  onDeleteBlock,
}) => {
  const { openDocWithId } = useEditorManagerContext()
  const { setShowVisual } = useEditorPropertiesContext()
  const { openSchemaPanel } = useSchemaPanelLayout()
  const { setView: setSchemaPanelView } = useSchemaPanelView()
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
      setShowVisual(false)
      openSchemaPanel()
      setSchemaPanelView('cur_file')

      const link = block.sourceLinks[0]
      if (link) {
        openDocWithId(link.docId, {
          gotoOffset: link.from ?? 0,
          keepCurrentView: true,
        })
        return
      }

      if (block.type === 'file' && block.docId) {
        openDocWithId(block.docId, {
          gotoOffset: 0,
          keepCurrentView: true,
        })
      }
    },
    [openDocWithId, openSchemaPanel, setSchemaPanelView, setShowVisual]
  )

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

  const handleDragOver = useCallback(
    (block: ComposerBlock, event: React.DragEvent<HTMLDivElement>) => {
      const currentDragState = dragStateRef.current
      if (!currentDragState) {
        return
      }

      const draggedBlock = composerDocument.blocks[currentDragState.blockId]
      const slot = getDropSlot(block, event.currentTarget, event.clientX)
      const isAllowed = canMoveBlock(
        composerDocument,
        draggedBlock,
        block,
        slot
      )

      if (!isAllowed) {
        setDragState(prev => {
          if (
            !prev ||
            prev.sessionId !== currentDragState.sessionId ||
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
    [composerDocument, composerDocument.blocks, getDropSlot]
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

      const draggedBlock = composerDocument.blocks[currentDragState.blockId]
      const slot = getDropSlot(block, event.currentTarget, event.clientX)

      if (!draggedBlock) {
        setDragState(null)
        return
      }

      const isAllowed = canMoveBlock(
        composerDocument,
        draggedBlock,
        block,
        slot
      )

      if (!isAllowed) {
        setDragState(null)
        return
      }

      event.preventDefault()

      setPendingMoveState({
        blockId: currentDragState.blockId,
        parentId: draggedBlock?.parentId ?? null,
        order: draggedBlock?.order ?? 0,
        blockType: draggedBlock.type,
        identityKind: draggedBlock.identity.kind,
        identityId: draggedBlock.identity.id,
      })

      setDragState(current =>
        current?.sessionId === currentDragState.sessionId ? null : current
      )

      try {
        await onMoveBlock(
          currentDragState.blockId,
          block.id,
          slot
        )
      } finally {
        setPendingMoveState(current =>
          current?.blockId === currentDragState.blockId ? null : current
        )
      }
    },
    [composerDocument, composerDocument.blocks, getDropSlot, onMoveBlock]
  )

  const handleRootDragOver = useCallback(
    (event: React.DragEvent<HTMLDivElement>) => {
      const currentDragState = dragStateRef.current
      if (!currentDragState) {
        return
      }

      const draggedBlock = composerDocument.blocks[currentDragState.blockId]
      const rootBlock = composerDocument.blocks[composerDocument.rootId]
      if (!draggedBlock) {
        setDragState(null)
        return
      }

      if (
        !canMoveBlock(composerDocument, draggedBlock, rootBlock, 'first-child')
      ) {
        setDragState(prev => {
          if (
            !prev ||
            prev.sessionId !== currentDragState.sessionId ||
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
    [composerDocument]
  )

  const handleRootDrop = useCallback(
    async (event: React.DragEvent<HTMLDivElement>) => {
      const currentDragState = dragStateRef.current
      if (!currentDragState) {
        return
      }

      const draggedBlock = composerDocument.blocks[currentDragState.blockId]
      const rootBlock = composerDocument.blocks[composerDocument.rootId]
      if (
        !canMoveBlock(composerDocument, draggedBlock, rootBlock, 'first-child')
      ) {
        setDragState(null)
        return
      }

      event.preventDefault()
      setPendingMoveState({
        blockId: currentDragState.blockId,
        parentId: draggedBlock?.parentId ?? null,
        order: draggedBlock?.order ?? 0,
        blockType: draggedBlock.type,
        identityKind: draggedBlock.identity.kind,
        identityId: draggedBlock.identity.id,
      })
      setDragState(current =>
        current?.sessionId === currentDragState.sessionId ? null : current
      )

      try {
        await onMoveBlock(
          currentDragState.blockId,
          rootBlock.id,
          'first-child'
        )
      } finally {
        setPendingMoveState(current =>
          current?.blockId === currentDragState.blockId ? null : current
        )
      }
    },
    [composerDocument, onMoveBlock]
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
        const dropIndicator =
          dragState?.targetBlockId === child.id ? dragState.slot : null

        return (
          <React.Fragment key={child.id}>
            <ComposerBlockNode
              block={child}
              depth={depth}
              canDrag={canDragBlock(composerDocument, child)}
              isDragSource={dragState?.blockId === child.id}
              isDropPendingSource={isPendingMoveBlock(child, pendingMoveState)}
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
      composerDocument,
      getOrderedChildren,
      handleDragOver,
      handleDragStart,
      handleDrop,
      handleNavigateToSource,
      onDeleteBlock,
      onUpdateBlock,
      pendingMoveState,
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
        <div
          className={`composer-block-tree__root-drop-zone${
            dragState?.targetBlockId === composerDocument.rootId &&
            dragState.slot === 'first-child'
              ? ' composer-block-tree__root-drop-zone--active'
              : ''
          }`}
          onDragEnter={handleRootDragOver}
          onDragOver={handleRootDragOver}
          onDrop={handleRootDrop}
        />
        {renderChildren(composerDocument.rootId, 0)}
      </div>
    </div>
  )
}

export default React.memo(ComposerBlockTree)
