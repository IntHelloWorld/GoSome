import { useCallback, useEffect, useMemo, useState } from 'react'
import type {
  ComposerBlock,
  ComposerDocument,
} from '../types/composer'
import type { ComposerSyncStatus } from '../types/composer'

export interface BlockStats {
  total: number
  synced: number
  textUnsynced: number
  summaryUnsynced: number
  empty: number
  generating: number
  errored: number
}

export interface ComposerDocumentState {
  document: ComposerDocument | null
  getOrderedChildren: (blockId: string) => ComposerBlock[]
  updateBlock: (id: string, patch: Partial<ComposerBlock>) => void
  moveBlock: (
    draggedBlockId: string,
    targetBlockId: string,
    placement?: 'before' | 'after'
  ) => void
  setChildOrder: (parentId: string, childIds: string[]) => void
  clearBlockPatch: (
    id: string,
    keys?: Array<keyof ComposerBlock | 'summary'>
  ) => void
  stats: BlockStats
}

const EMPTY_STATS: BlockStats = {
  total: 0,
  synced: 0,
  textUnsynced: 0,
  summaryUnsynced: 0,
  empty: 0,
  generating: 0,
  errored: 0,
}

function hasStatus(
  block: ComposerBlock
): block is ComposerBlock & { syncStatus: ComposerSyncStatus } {
  return 'syncStatus' in block
}

function mergeBlockPatch(
  block: ComposerBlock,
  patch: Partial<ComposerBlock>
): ComposerBlock {
  const merged = {
    ...block,
    ...patch,
    summary:
      patch.summary || block.summary
        ? {
            ...(block.summary || {}),
            ...(patch.summary || {}),
          }
        : undefined,
  } as ComposerBlock

  return merged
}

function computeStats(doc: ComposerDocument): BlockStats {
  const stats = { ...EMPTY_STATS }
  for (const block of Object.values(doc.blocks)) {
    if (!hasStatus(block)) continue
    stats.total++
    switch (block.syncStatus) {
      case 'synced':
        stats.synced++
        break
      case 'text_unsynced':
        stats.textUnsynced++
        break
      case 'summary_unsynced':
        stats.summaryUnsynced++
        break
      case 'empty':
        stats.empty++
        break
    }

    if (block.summary.status === 'generating') {
      stats.generating++
    }

    if (block.summary.status === 'error') {
      stats.errored++
    }
  }
  return stats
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
): number {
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

  const fileBlock = blocks[fileBlockId]
  if (!fileBlock || fileBlock.type !== 'file') {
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

function moveFileSubtreeInFlatList(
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

export function useComposerDocumentState(
  baseDocument: ComposerDocument | null
): ComposerDocumentState {
  const [patches, setPatches] = useState<Record<string, Partial<ComposerBlock>>>(
    {}
  )
  const [childOrderOverrides, setChildOrderOverrides] = useState<
    Record<string, string[]>
  >({})

  useEffect(() => {
    if (!baseDocument) {
      return
    }

    setChildOrderOverrides(prev => {
      let changed = false
      const next = { ...prev }

      for (const [parentId, overriddenChildIds] of Object.entries(prev)) {
        const baseChildIds = baseDocument.blocks[parentId]?.childIds ?? []

        if (
          overriddenChildIds.length === baseChildIds.length &&
          overriddenChildIds.every((id, index) => id === baseChildIds[index])
        ) {
          delete next[parentId]
          changed = true
        }
      }

      return changed ? next : prev
    })
  }, [baseDocument])

  const document = useMemo<ComposerDocument | null>(() => {
    if (!baseDocument) return null
    const blocks = { ...baseDocument.blocks }
    for (const [id, patch] of Object.entries(patches)) {
      if (blocks[id]) {
        blocks[id] = mergeBlockPatch(blocks[id], patch)
      }
    }

    for (const [parentId, overriddenChildIds] of Object.entries(
      childOrderOverrides
    )) {
      const parent = blocks[parentId]
      if (!parent) {
        continue
      }

      const baseChildIds = (parent.childIds ?? []).filter(id => {
        const child = blocks[id]
        return child && child.parentId === parentId
      })
      const nextChildIds = overriddenChildIds
        .filter(id => {
          const child = blocks[id]
          return child && child.parentId === parentId
        })
        .concat(baseChildIds.filter(id => !overriddenChildIds.includes(id)))

      blocks[parentId] = {
        ...parent,
        childIds: nextChildIds,
      }

      nextChildIds.forEach((childId, index) => {
        const child = blocks[childId]
        if (!child) {
          return
        }

        blocks[childId] = {
          ...child,
          order: index,
        }
      })
    }

    return { ...baseDocument, blocks }
  }, [baseDocument, childOrderOverrides, patches])

  const getOrderedChildren = useCallback(
    (blockId: string): ComposerBlock[] => {
      if (!document) return []
      const parent = document.blocks[blockId]
      if (!parent) return []
      return parent.childIds
        .map(id => document.blocks[id])
        .filter(Boolean)
        .sort((a, b) => a.order - b.order)
    },
    [document]
  )

  const updateBlock = useCallback((id: string, patch: Partial<ComposerBlock>) => {
    setPatches(prev => ({
      ...prev,
      [id]: { ...(prev[id] || {}), ...patch },
    }))
  }, [])

  const moveBlock = useCallback(
    (
      draggedBlockId: string,
      targetBlockId: string,
      placement: 'before' | 'after' = 'before'
    ) => {
      if (!document || draggedBlockId === targetBlockId) {
        return
      }

      const draggedBlock = document.blocks[draggedBlockId]
      const targetBlock = document.blocks[targetBlockId]

      if (!draggedBlock || !targetBlock) {
        return
      }

      const isFileMove =
        draggedBlock.type === 'file' && targetBlock.type === 'file'
      if (
        !isFileMove &&
        (!draggedBlock.parentId || draggedBlock.parentId !== targetBlock.parentId)
      ) {
        return
      }

      const parentId = draggedBlock.parentId
      if (!parentId) {
        return
      }

      const parent = document.blocks[parentId]
      if (!parent) {
        return
      }

      const siblingIds = [...parent.childIds]
      const nextSiblingIds = isFileMove
        ? moveFileSubtreeInFlatList(
            siblingIds,
            document.blocks,
            draggedBlockId,
            targetBlockId,
            placement
          )
        : (() => {
            const draggedIndex = siblingIds.indexOf(draggedBlockId)
            const targetIndex = siblingIds.indexOf(targetBlockId)

            if (draggedIndex === -1 || targetIndex === -1) {
              return null
            }

            const reorderedSiblingIds = siblingIds.filter(id => id !== draggedBlockId)
            const filteredTargetIndex = reorderedSiblingIds.indexOf(targetBlockId)
            if (filteredTargetIndex === -1) {
              return null
            }

            const rawInsertIndex =
              placement === 'after'
                ? filteredTargetIndex + 1
                : filteredTargetIndex
            const insertIndex = Math.min(
              rawInsertIndex,
              reorderedSiblingIds.length
            )

            reorderedSiblingIds.splice(insertIndex, 0, draggedBlockId)
            return reorderedSiblingIds
          })()

      if (!nextSiblingIds) {
        return
      }

      if (nextSiblingIds.every((id, index) => id === siblingIds[index])) {
        return
      }

      setChildOrderOverrides(prev => ({
        ...prev,
        [parentId]: nextSiblingIds,
      }))
    },
    [document]
  )

  const setChildOrder = useCallback((parentId: string, childIds: string[]) => {
    setChildOrderOverrides(prev => {
      const existing = prev[parentId]
      if (
        existing &&
        existing.length === childIds.length &&
        existing.every((id, index) => id === childIds[index])
      ) {
        return prev
      }

      return {
        ...prev,
        [parentId]: childIds,
      }
    })
  }, [])

  const clearBlockPatch = useCallback((
    id: string,
    keys?: Array<keyof ComposerBlock | 'summary'>
  ) => {
    setPatches(prev => {
      const existingPatch = prev[id]
      if (!existingPatch) {
        return prev
      }

      if (!keys || keys.length === 0) {
        const next = { ...prev }
        delete next[id]
        return next
      }

      const nextPatch = { ...existingPatch }
      for (const key of keys) {
        delete nextPatch[key]
      }

      if (Object.keys(nextPatch).length === 0) {
        const next = { ...prev }
        delete next[id]
        return next
      }

      return {
        ...prev,
        [id]: nextPatch,
      }
    })
  }, [])

  const stats = useMemo(
    () => (document ? computeStats(document) : EMPTY_STATS),
    [document]
  )

  return {
    document,
    getOrderedChildren,
    updateBlock,
    moveBlock,
    setChildOrder,
    clearBlockPatch,
    stats,
  }
}
