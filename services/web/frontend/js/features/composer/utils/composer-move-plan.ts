import {
  isComposerFileBlock,
  type ComposerBlock,
  type ComposerDocument,
} from '../types/composer'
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

  const isIncludeFileMove =
    isComposerFileBlock(draggedBlock) && draggedBlock.identity.kind === 'include'
  const includeCurrentHostDocId = isIncludeFileMove
    ? getFileHostDocId(draggedBlock)
    : null
  if (
    isIncludeFileMove &&
    (!draggedBlock.docId ||
      !includeCurrentHostDocId ||
      sourceRange.docId !== includeCurrentHostDocId)
  ) {
    return null
  }

  return {
    moveId: createMoveId(),
    kind: isIncludeFileMove ? 'include-file' : 'content-block',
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
    ...(isIncludeFileMove && draggedBlock.docId && includeCurrentHostDocId
      ? {
          includeFile: {
            includedDocId: draggedBlock.docId,
            currentHostDocId: includeCurrentHostDocId,
            targetHostDocId: targetDocId,
            includeCommandRange: sourceRange,
          },
        }
      : {}),
  }
}
