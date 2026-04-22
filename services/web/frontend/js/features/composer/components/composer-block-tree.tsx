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
  paragraphId: string
  parentId: string
  expectedParagraphIds: string[]
}

function getBlockIdentity(block: ComposerBlock) {
  return block.paragraphId ?? block.id
}

function getFileHostDocId(block: ComposerBlock | null | undefined) {
  if (!block || block.type !== 'file') {
    return null
  }

  return block.hostDocId ?? block.sourceLinks[0]?.docId ?? null
}

function getFileDepthById(
  blocks: Record<string, ComposerBlock>,
  fileBlockId: string,
  depthCache: Map<string, number>
) {
  const cached = depthCache.get(fileBlockId)
  if (cached !== undefined) {
    return cached
  }

  const fileBlock = blocks[fileBlockId]
  if (!fileBlock || fileBlock.type !== 'file') {
    depthCache.set(fileBlockId, 0)
    return 0
  }

  const hostDocId = getFileHostDocId(fileBlock)
  if (!hostDocId) {
    depthCache.set(fileBlockId, 0)
    return 0
  }

  const hostBlock = Object.values(blocks).find(
    block => block.type === 'file' && block.docId === hostDocId
  )
  const depth = hostBlock
    ? getFileDepthById(blocks, hostBlock.id, depthCache) + 1
    : 0
  depthCache.set(fileBlockId, depth)
  return depth
}

function getFileSubtreeRange(
  siblingIds: string[],
  blocks: Record<string, ComposerBlock>,
  fileBlockId: string
) {
  const start = siblingIds.indexOf(fileBlockId)
  if (start === -1) {
    return null
  }

  const currentBlock = blocks[fileBlockId]
  if (!currentBlock || currentBlock.type !== 'file') {
    return null
  }

  const depthCache = new Map<string, number>()
  const currentDepth = getFileDepthById(blocks, fileBlockId, depthCache)
  let end = start + 1

  while (end < siblingIds.length) {
    const nextBlock = blocks[siblingIds[end]]
    if (!nextBlock || nextBlock.type !== 'file') {
      end += 1
      continue
    }

    if (getFileDepthById(blocks, nextBlock.id, depthCache) <= currentDepth) {
      break
    }

    end += 1
  }

  return { start, end }
}

function getExpectedFileOrder(
  siblingIds: string[],
  blocks: Record<string, ComposerBlock>,
  draggedBlockId: string,
  targetBlockId: string,
  placement: 'before' | 'after'
) {
  const draggedBlock = blocks[draggedBlockId]
  const targetBlock = blocks[targetBlockId]
  if (
    !draggedBlock ||
    !targetBlock ||
    draggedBlock.type !== 'file' ||
    targetBlock.type !== 'file'
  ) {
    return null
  }

  if (getFileHostDocId(draggedBlock) !== getFileHostDocId(targetBlock)) {
    return null
  }

  const draggedRange = getFileSubtreeRange(siblingIds, blocks, draggedBlockId)
  const targetRange = getFileSubtreeRange(siblingIds, blocks, targetBlockId)
  if (!draggedRange || !targetRange) {
    return null
  }

  const draggedIds = siblingIds.slice(draggedRange.start, draggedRange.end)
  const remainingIds = siblingIds.filter(id => !draggedIds.includes(id))
  const adjustedTargetStart =
    targetRange.start > draggedRange.start
      ? targetRange.start - draggedIds.length
      : targetRange.start
  const adjustedTargetEnd =
    targetRange.end > draggedRange.end
      ? targetRange.end - draggedIds.length
      : targetRange.end
  const insertIndex =
    placement === 'before' ? adjustedTargetStart : adjustedTargetEnd

  remainingIds.splice(insertIndex, 0, ...draggedIds)
  return remainingIds
}

function canReorderBlocks(
  draggedBlock: ComposerBlock | null | undefined,
  targetBlock: ComposerBlock | null | undefined,
  placement?: 'before' | 'after'
) {
  if (!draggedBlock || !targetBlock || draggedBlock.id === targetBlock.id) {
    return false
  }

  const involvesFile =
    draggedBlock.type === 'file' || targetBlock.type === 'file'

  if (!involvesFile) {
    if (!draggedBlock.parentId || draggedBlock.parentId !== targetBlock.parentId) {
      return false
    }

    return true
  }

  if (draggedBlock.type !== 'file' || targetBlock.type !== 'file') {
    return false
  }

  const draggedHostDocId = getFileHostDocId(draggedBlock)
  if (!draggedHostDocId) {
    return false
  }

  const targetHostDocId = getFileHostDocId(targetBlock)
  return Boolean(targetHostDocId && draggedHostDocId === targetHostDocId)
}

function getReorderedKeys(
  childParagraphIds: string[],
  draggedParagraphId: string,
  targetParagraphId: string,
  placement: 'before' | 'after'
) {
  const draggedIndex = childParagraphIds.indexOf(draggedParagraphId)
  const targetIndex = childParagraphIds.indexOf(targetParagraphId)

  if (draggedIndex === -1 || targetIndex === -1) {
    return null
  }

  const nextChildParagraphIds = childParagraphIds.filter(
    paragraphId => paragraphId !== draggedParagraphId
  )
  const filteredTargetIndex = nextChildParagraphIds.indexOf(targetParagraphId)
  if (filteredTargetIndex === -1) {
    return null
  }

  const rawInsertIndex =
    placement === 'after' ? filteredTargetIndex + 1 : filteredTargetIndex
  const insertIndex = Math.min(rawInsertIndex, nextChildParagraphIds.length)
  nextChildParagraphIds.splice(insertIndex, 0, draggedParagraphId)

  return nextChildParagraphIds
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
    if (!pendingMoveState) {
      return
    }

    const currentChildParagraphIds =
      (composerDocument.blocks[pendingMoveState.parentId]?.childIds ?? [])
        .map(childId => composerDocument.blocks[childId])
        .filter(Boolean)
        .map(getBlockIdentity)

    if (
      currentChildParagraphIds.length ===
        pendingMoveState.expectedParagraphIds.length &&
      currentChildParagraphIds.every(
        (paragraphId, index) =>
          paragraphId === pendingMoveState.expectedParagraphIds[index]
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
      setShowVisual(false)
      openSchemaPanel()
      setSchemaPanelView('cur_file')

      if (block.type === 'file' && block.docId) {
        openDocWithId(block.docId, {
          gotoOffset: 0,
          keepCurrentView: true,
        })
        return
      }

      const link = block.sourceLinks[0]
      if (!link) return
      openDocWithId(link.docId, {
        gotoOffset: link.from ?? 0,
        keepCurrentView: true,
      })
    },
    [openDocWithId, openSchemaPanel, setSchemaPanelView, setShowVisual]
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

      const draggedBlock = composerDocument.blocks[currentDragState.blockId]
      const rect = event.currentTarget.getBoundingClientRect()
      const placement =
        event.clientY < rect.top + rect.height / 2 ? 'before' : 'after'
      const isAllowed = canReorderBlocks(draggedBlock, block, placement)

      if (!isAllowed) {
        return
      }

      event.preventDefault()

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
    [composerDocument.blocks]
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

      const rect = event.currentTarget.getBoundingClientRect()
      const placement =
        event.clientY < rect.top + rect.height / 2 ? 'before' : 'after'
      const draggedBlock = composerDocument.blocks[currentDragState.blockId]

      const isAllowed = canReorderBlocks(draggedBlock, block, placement)

      if (!isAllowed) {
        setDragState(null)
        return
      }

      event.preventDefault()

      const parent = composerDocument.blocks[currentDragState.parentId]
      const expectedParagraphIds = parent
        ? block.type === 'file' &&
          draggedBlock?.type === 'file'
          ? getExpectedFileOrder(
              parent.childIds,
              composerDocument.blocks,
              currentDragState.blockId,
              block.id,
              placement
            )?.map(id => getBlockIdentity(composerDocument.blocks[id]))
          : getReorderedKeys(
              parent.childIds
                .map(childId => composerDocument.blocks[childId])
                .filter(Boolean)
                .map(getBlockIdentity),
              getBlockIdentity(composerDocument.blocks[currentDragState.blockId]),
              getBlockIdentity(block),
              placement
            )
        : null

      if (!currentDragState.parentId || !expectedParagraphIds) {
        setDragState(current =>
          current?.sessionId === currentDragState.sessionId ? null : current
        )
        return
      }

      setPendingMoveState({
        paragraphId: getBlockIdentity(
          composerDocument.blocks[currentDragState.blockId]
        ),
        parentId: currentDragState.parentId,
        expectedParagraphIds,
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
          current?.paragraphId ===
            getBlockIdentity(composerDocument.blocks[currentDragState.blockId])
            ? null
            : current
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
        const childParagraphId = getBlockIdentity(child)
        const dropIndicator =
          dragState?.targetBlockId === child.id ? dragState.placement : null

        return (
          <React.Fragment key={childParagraphId}>
            <ComposerBlockNode
              block={child}
              depth={depth}
              isDragSource={dragState?.blockId === child.id}
              isDropPendingSource={
                pendingMoveState?.paragraphId === childParagraphId
              }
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
        {renderChildren(composerDocument.rootId, 0)}
      </div>
    </div>
  )
}

export default React.memo(ComposerBlockTree)
