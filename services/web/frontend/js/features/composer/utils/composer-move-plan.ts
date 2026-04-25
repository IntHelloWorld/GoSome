import type { ComposerBlock, ComposerDocument } from '../types/composer'
import type { ComposerMovePlan } from '../types/composer-move'
import {
  getFileHostDocId,
  resolveMoveDestination,
  type ComposerBlockMoveSlot,
} from './composer-block-move'
import type { ComposerSourceRange } from './composer-source-ranges'

function createMoveId() {
  return `move_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
}

export function createComposerMovePlan(params: {
  document: ComposerDocument
  draggedBlock: ComposerBlock
  targetBlock: ComposerBlock
  slot: ComposerBlockMoveSlot
  sourceRange: ComposerSourceRange
  targetDocId: string
  insertAt: number
}): ComposerMovePlan | null {
  const {
    document,
    draggedBlock,
    targetBlock,
    slot,
    sourceRange,
    targetDocId,
    insertAt,
  } = params
  const destination = resolveMoveDestination(
    document,
    draggedBlock,
    targetBlock,
    slot
  )

  if (!destination) {
    return null
  }

  return {
    moveId: createMoveId(),
    draggedBlockId: draggedBlock.id,
    targetBlockId: targetBlock.id,
    slot,
    snapshotVersion: document.version,
    source: {
      docId: sourceRange.docId,
      range: sourceRange,
      parentId: draggedBlock.parentId,
      blockIdentity: {
        kind: draggedBlock.identity.kind,
        id: draggedBlock.identity.id,
        type: draggedBlock.type,
      },
    },
    target: {
      docId: targetDocId,
      insertAt,
      parentId: destination.parentId,
      insertIndex: destination.insertIndex,
      previousSiblingId: destination.previousSiblingId,
      nextSiblingId: destination.nextSiblingId,
      blockIdentity: {
        kind: targetBlock.identity.kind,
        id: targetBlock.identity.id,
        type: targetBlock.type,
      },
    },
    projectedTreePatch: {
      blockParentId: destination.parentId,
      blockOrder: destination.insertIndex,
      subtreeDocId: draggedBlock.type === 'file' ? undefined : targetDocId,
      hostDocId: draggedBlock.type === 'file' ? targetDocId : getFileHostDocId(draggedBlock),
    },
  }
}

export function isComposerMovePlanApplied(
  document: ComposerDocument,
  plan: ComposerMovePlan
) {
  const draggedBlock = document.blocks[plan.draggedBlockId]
  const parentBlock = document.blocks[plan.projectedTreePatch.blockParentId]

  if (!draggedBlock || !parentBlock) {
    return false
  }

  if (
    draggedBlock.parentId !== plan.projectedTreePatch.blockParentId ||
    draggedBlock.order !== plan.projectedTreePatch.blockOrder
  ) {
    return false
  }

  if (
    draggedBlock.type === 'file' &&
    plan.projectedTreePatch.hostDocId &&
    getFileHostDocId(draggedBlock) !== plan.projectedTreePatch.hostDocId
  ) {
    return false
  }

  return parentBlock.childIds[plan.projectedTreePatch.blockOrder] === draggedBlock.id
}
