import { useCallback, useEffect, useMemo, useState } from 'react'
import type {
  ComposerBlock,
  ComposerDocument,
} from '../types/composer'
import type { ComposerSyncStatus } from '../types/composer'
import type { ComposerMovePlan, ComposerProjectedMove } from '../types/composer-move'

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
  applyOptimisticMove: (
    plan: ComposerMovePlan
  ) => {
    commit: () => void
    rollback: () => void
  }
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

function pruneResolvedPatch(
  baseBlock: ComposerBlock | undefined,
  patch: Partial<ComposerBlock>
) {
  if (!baseBlock) {
    return patch
  }

  let changed = false
  const nextPatch: Partial<ComposerBlock> = { ...patch }

  for (const [rawKey, patchValue] of Object.entries(patch)) {
    const key = rawKey as keyof ComposerBlock

    if (key === 'summary' && patchValue && baseBlock.summary) {
      const summaryPatch = patchValue as ComposerBlock['summary']
      const nextSummaryPatch = { ...summaryPatch }

      for (const [summaryKey, summaryValue] of Object.entries(summaryPatch)) {
        if (
          baseBlock.summary?.[summaryKey as keyof typeof baseBlock.summary] ===
          summaryValue
        ) {
          delete nextSummaryPatch[summaryKey as keyof typeof nextSummaryPatch]
          changed = true
        }
      }

      if (Object.keys(nextSummaryPatch).length === 0) {
        delete nextPatch.summary
        changed = true
      } else {
        nextPatch.summary = nextSummaryPatch
      }

      continue
    }

    if (baseBlock[key] === patchValue) {
      delete nextPatch[key]
      changed = true
    }
  }

  return changed ? nextPatch : patch
}

function updateChildOrder(
  blocks: Record<string, ComposerBlock>,
  parentId: string,
  childIds: string[]
) {
  const parent = blocks[parentId]
  if (!parent) {
    return
  }

  blocks[parentId] = {
    ...parent,
    childIds,
  }

  childIds.forEach((childId, index) => {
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

function collectSubtreeBlocks(document: ComposerDocument, rootBlockId: string) {
  const subtreeBlocks: Record<string, ComposerBlock> = {}
  const visit = (blockId: string) => {
    const block = document.blocks[blockId]
    if (!block || subtreeBlocks[blockId]) {
      return
    }

    subtreeBlocks[blockId] = block
    block.childIds.forEach(visit)
  }

  visit(rootBlockId)
  return subtreeBlocks
}

function getFileHostDocId(block: ComposerBlock) {
  return block.type === 'file'
    ? block.hostDocId ?? block.sourceLinks[0]?.docId ?? null
    : null
}

function isBlockMatchingMoveSource(block: ComposerBlock, plan: ComposerMovePlan) {
  return (
    block.type === plan.source.blockIdentity.type &&
    block.identity.kind === plan.source.blockIdentity.kind &&
    block.identity.id === plan.source.blockIdentity.id
  )
}

function isSameMoveSource(left: ComposerMovePlan, right: ComposerMovePlan) {
  return (
    left.source.blockIdentity.type === right.source.blockIdentity.type &&
    left.source.blockIdentity.kind === right.source.blockIdentity.kind &&
    left.source.blockIdentity.id === right.source.blockIdentity.id
  )
}

function isBlockAtProjectedDestination(
  block: ComposerBlock,
  plan: ComposerMovePlan
) {
  if (!isBlockMatchingMoveSource(block, plan)) {
    return false
  }

  if (
    block.type === 'file' &&
    plan.projectedTreePatch.hostDocId &&
    getFileHostDocId(block) !== plan.projectedTreePatch.hostDocId
  ) {
    return false
  }

  if (
    block.type !== 'file' &&
    plan.projectedTreePatch.subtreeDocId &&
    block.docId !== plan.projectedTreePatch.subtreeDocId
  ) {
    return false
  }

  return block.parentId === plan.projectedTreePatch.blockParentId
}

function findProjectedDestinationBlock(
  document: ComposerDocument,
  plan: ComposerMovePlan
) {
  return Object.values(document.blocks).find(block =>
    isBlockAtProjectedDestination(block, plan)
  )
}

function isMoveAppliedInBaseDocument(
  document: ComposerDocument,
  plan: ComposerMovePlan
) {
  const projectedDestinationBlock = findProjectedDestinationBlock(document, plan)
  if (!projectedDestinationBlock) {
    return false
  }

  const parentBlock = document.blocks[plan.projectedTreePatch.blockParentId]
  if (!parentBlock) {
    return false
  }

  return (
    projectedDestinationBlock.order === plan.projectedTreePatch.blockOrder &&
    parentBlock.childIds[plan.projectedTreePatch.blockOrder] ===
      projectedDestinationBlock.id
  )
}

function removeChildFromParent(
  blocks: Record<string, ComposerBlock>,
  child: ComposerBlock
) {
  if (!child.parentId) {
    return
  }

  const parent = blocks[child.parentId]
  if (!parent) {
    return
  }

  updateChildOrder(
    blocks,
    parent.id,
    parent.childIds.filter(childId => childId !== child.id)
  )
}

function applyOptimisticMoveToDocument(
  document: ComposerDocument,
  projectedMove: ComposerProjectedMove
) {
  const { plan } = projectedMove
  const projectedDestinationBlock = findProjectedDestinationBlock(document, plan)
  if (projectedDestinationBlock) {
    const blocks = { ...document.blocks }
    const staleDraggedBlock = blocks[plan.draggedBlockId]

    if (
      staleDraggedBlock &&
      staleDraggedBlock.id !== projectedDestinationBlock.id
    ) {
      removeChildFromParent(blocks, staleDraggedBlock)
    }

    return {
      ...document,
      blocks,
    }
  }

  const draggedBlock =
    document.blocks[plan.draggedBlockId] ??
    projectedMove.subtreeBlocks?.[plan.draggedBlockId]
  if (!draggedBlock) {
    return document
  }

  const previousParentId = draggedBlock.parentId
  const nextParentId = plan.projectedTreePatch.blockParentId
  const nextParent = document.blocks[nextParentId]
  if (!nextParent) {
    return document
  }

  const blocks = {
    ...(projectedMove.subtreeBlocks ?? {}),
    ...document.blocks,
  }
  const nextChildIds = nextParent.childIds.filter(childId => childId !== draggedBlock.id)
  const insertIndex = Math.min(plan.projectedTreePatch.blockOrder, nextChildIds.length)
  nextChildIds.splice(insertIndex, 0, draggedBlock.id)

  blocks[draggedBlock.id] = {
    ...draggedBlock,
    parentId: nextParentId,
    order: insertIndex,
    ...(draggedBlock.type === 'file' && plan.projectedTreePatch.hostDocId
      ? { hostDocId: plan.projectedTreePatch.hostDocId }
      : {}),
    ...(draggedBlock.type !== 'file' && plan.projectedTreePatch.subtreeDocId
      ? { docId: plan.projectedTreePatch.subtreeDocId }
      : {}),
  }

  if (previousParentId) {
    const previousParent = blocks[previousParentId]
    if (previousParent) {
      updateChildOrder(
        blocks,
        previousParentId,
        previousParent.childIds.filter(childId => childId !== draggedBlock.id)
      )
    }
  }

  updateChildOrder(blocks, nextParentId, nextChildIds)

  return {
    ...document,
    blocks,
  }
}

export function useComposerDocumentState(
  baseDocument: ComposerDocument | null
): ComposerDocumentState {
  const [patches, setPatches] = useState<Record<string, Partial<ComposerBlock>>>(
    {}
  )
  const [optimisticMoves, setOptimisticMoves] = useState<ComposerProjectedMove[]>(
    []
  )

  useEffect(() => {
    if (!baseDocument) {
      return
    }

    setPatches(prev => {
      let changed = false
      const next: Record<string, Partial<ComposerBlock>> = {}

      for (const [blockId, patch] of Object.entries(prev)) {
        const prunedPatch = pruneResolvedPatch(baseDocument.blocks[blockId], patch)
        if (Object.keys(prunedPatch).length === 0) {
          changed = true
          continue
        }

        if (prunedPatch !== patch) {
          changed = true
        }

        next[blockId] = prunedPatch
      }

      return changed ? next : prev
    })
  }, [baseDocument])

  useEffect(() => {
    if (!baseDocument) {
      return
    }

    setOptimisticMoves(prev =>
      prev.filter(move => {
        if (move.status === 'failed') {
          return false
        }

        return (
          move.status === 'pending' ||
          !isMoveAppliedInBaseDocument(baseDocument, move.plan)
        )
      })
    )
  }, [baseDocument])

  const document = useMemo<ComposerDocument | null>(() => {
    if (!baseDocument) return null
    const blocks = { ...baseDocument.blocks }
    for (const [id, patch] of Object.entries(patches)) {
      if (blocks[id]) {
        blocks[id] = mergeBlockPatch(blocks[id], patch)
      }
    }

    return optimisticMoves.reduce(
      (currentDocument, move) =>
        applyOptimisticMoveToDocument(currentDocument, move),
      { ...baseDocument, blocks }
    )
  }, [baseDocument, optimisticMoves, patches])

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

  const applyOptimisticMove = useCallback((
    plan: ComposerMovePlan
  ) => {
    const id = plan.moveId
    const operation: ComposerProjectedMove = {
      id,
      plan,
      status: 'pending',
      subtreeBlocks: document
        ? collectSubtreeBlocks(document, plan.draggedBlockId)
        : undefined,
    }

    setOptimisticMoves(prev => [
      ...prev.filter(move => !isSameMoveSource(move.plan, plan)),
      operation,
    ])

    const removeOperation = () => {
      setOptimisticMoves(prev => prev.filter(move => move.id !== id))
    }

    return {
      commit: () => {
        setOptimisticMoves(prev =>
          prev.map(move =>
            move.id === id ? { ...move, status: 'committed' } : move
          )
        )
      },
      rollback: removeOperation,
    }
  }, [document])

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
    applyOptimisticMove,
    clearBlockPatch,
    stats,
  }
}
