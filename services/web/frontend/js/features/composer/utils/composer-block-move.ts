import {
  COMPOSER_BLOCK_TYPE,
  isComposerContentBlock,
  isComposerFileBlock,
  isComposerRootBlock,
  isComposerSectionBlock,
  type ComposerBlock,
  type ComposerDocument,
} from '../types/composer'

export type ComposerBlockMoveSlot =
  | 'before-sibling'
  | 'after-sibling'
  | 'first-child'

export interface ComposerResolvedMoveDestination {
  parentId: string
  siblingIds: string[]
  insertIndex: number
  nextSiblingId: string | null
  previousSiblingId: string | null
}

interface ComposerValidMoveContext {
  parent: ComposerBlock
  insertIndex: number
}

export function getFileHostDocId(block: ComposerBlock | null | undefined) {
  if (!isComposerFileBlock(block)) {
    return null
  }

  return block.hostDocId ?? block.sourceLinks[0]?.docId ?? null
}

export function isTopLevelFileBlock(
  document: ComposerDocument,
  block: ComposerBlock | null | undefined
) {
  return Boolean(
    block &&
      isComposerFileBlock(block) &&
      (block.parentId === document.rootId || !block.parentId)
  )
}

export function isTargetWithinDraggedSubtree(
  document: ComposerDocument,
  draggedBlock: ComposerBlock,
  targetBlock: ComposerBlock
) {
  if (targetBlock.id === draggedBlock.id) {
    return true
  }

  let current = targetBlock.parentId
  while (current) {
    if (current === draggedBlock.id) {
      return true
    }
    current = document.blocks[current]?.parentId ?? null
  }
  return false
}

function getSectionLevel(block: ComposerBlock) {
  return isComposerSectionBlock(block) && typeof block.sectionLevel === 'number'
    ? block.sectionLevel
    : null
}

function canAcceptChild(parent: ComposerBlock, child: ComposerBlock) {
  if (isComposerRootBlock(parent) || isComposerContentBlock(parent)) {
    return false
  }

  if (isComposerFileBlock(child) || isComposerContentBlock(child)) {
    return true
  }

  if (!isComposerSectionBlock(child)) {
    return false
  }

  const parentLevel = getSectionLevel(parent)
  const childLevel = getSectionLevel(child)
  if (parentLevel !== null && childLevel !== null) {
    return childLevel > parentLevel
  }

  return isComposerFileBlock(parent) || isComposerSectionBlock(parent)
}

function isSectionMoveTargetAllowed(
  draggedBlock: ComposerBlock,
  targetBlock: ComposerBlock,
  slot: ComposerBlockMoveSlot
) {
  if (!isComposerSectionBlock(draggedBlock)) {
    return true
  }

  const draggedLevel = getSectionLevel(draggedBlock)
  const targetLevel = getSectionLevel(targetBlock)

  if (slot === 'before-sibling' || slot === 'after-sibling') {
    if (!isComposerSectionBlock(targetBlock)) {
      return false
    }

    if (draggedLevel !== null && targetLevel !== null) {
      return draggedLevel === targetLevel
    }

    return targetBlock.type === draggedBlock.type
  }

  if (slot === 'first-child') {
    if (isComposerFileBlock(targetBlock)) {
      const draggedLevel = getSectionLevel(draggedBlock)
      return draggedLevel === null
        ? draggedBlock.type === COMPOSER_BLOCK_TYPE.SECTION
        : draggedLevel <= 3
    }

    if (!isComposerSectionBlock(targetBlock)) {
      return false
    }

    if (draggedLevel !== null && targetLevel !== null) {
      return draggedLevel === targetLevel + 1
    }

    return (
      (draggedBlock.type === COMPOSER_BLOCK_TYPE.SUBSECTION &&
        targetBlock.type === COMPOSER_BLOCK_TYPE.SECTION) ||
      (draggedBlock.type === COMPOSER_BLOCK_TYPE.SUBSUBSECTION &&
        targetBlock.type === COMPOSER_BLOCK_TYPE.SUBSECTION)
    )
  }

  return false
}

function isFileOrLeafMoveTargetAllowed(
  draggedBlock: ComposerBlock,
  targetBlock: ComposerBlock,
  slot: ComposerBlockMoveSlot
) {
  if (!isComposerFileBlock(draggedBlock) && !isComposerContentBlock(draggedBlock)) {
    return true
  }

  return (
    (slot !== 'before-sibling' && slot !== 'after-sibling') ||
    !isComposerSectionBlock(targetBlock)
  )
}

function getDropParent(
  document: ComposerDocument,
  targetBlock: ComposerBlock,
  slot: ComposerBlockMoveSlot
) {
  if (slot === 'first-child') {
    return targetBlock
  }

  if (!targetBlock.parentId) {
    return null
  }

  return document.blocks[targetBlock.parentId] ?? null
}

function isMoveDestinationAllowed(
  parent: ComposerBlock,
  draggedBlock: ComposerBlock,
  targetBlock: ComposerBlock,
  slot: ComposerBlockMoveSlot
) {
  return (
    isSectionMoveTargetAllowed(draggedBlock, targetBlock, slot) &&
    isFileOrLeafMoveTargetAllowed(draggedBlock, targetBlock, slot) &&
    canAcceptChild(parent, draggedBlock)
  )
}

function getMoveInsertIndex(
  parent: ComposerBlock,
  targetBlock: ComposerBlock,
  slot: ComposerBlockMoveSlot
) {
  if (slot === 'first-child') {
    return 0
  }

  const targetIndex = parent.childIds.indexOf(targetBlock.id)
  if (targetIndex === -1) {
    return null
  }

  return slot === 'before-sibling' ? targetIndex : targetIndex + 1
}

function isMoveSourceAllowed(
  document: ComposerDocument,
  block: ComposerBlock | null | undefined
) {
  if (!block || isComposerRootBlock(block)) {
    return false
  }

  if (!isComposerFileBlock(block)) {
    return true
  }

  return (
    block.identity.kind === 'include' &&
    !isTopLevelFileBlock(document, block) &&
    Boolean(getFileHostDocId(block))
  )
}

function isMoveWithinDraggedSubtree(
  document: ComposerDocument,
  draggedBlock: ComposerBlock,
  targetBlock: ComposerBlock,
  parentBlock: ComposerBlock,
  slot: ComposerBlockMoveSlot
) {
  if (slot === 'first-child') {
    return isTargetWithinDraggedSubtree(document, draggedBlock, targetBlock)
  }

  return isTargetWithinDraggedSubtree(document, draggedBlock, parentBlock)
}

function getValidMoveContext(
  document: ComposerDocument,
  draggedBlock: ComposerBlock,
  targetBlock: ComposerBlock,
  slot: ComposerBlockMoveSlot
): ComposerValidMoveContext | null {
  if (
    draggedBlock.id === targetBlock.id ||
    !isMoveSourceAllowed(document, draggedBlock) ||
    isTopLevelFileBlock(document, targetBlock)
  ) {
    return null
  }

  const parent = getDropParent(document, targetBlock, slot)
  if (!parent) {
    return null
  }

  if (
    isMoveWithinDraggedSubtree(
      document,
      draggedBlock,
      targetBlock,
      parent,
      slot
    )
  ) {
    return null
  }

  if (!isMoveDestinationAllowed(parent, draggedBlock, targetBlock, slot)) {
    return null
  }

  const insertIndex = getMoveInsertIndex(parent, targetBlock, slot)
  if (insertIndex === null) {
    return null
  }

  return {
    parent,
    insertIndex,
  }
}

export function resolveMoveDestination(
  document: ComposerDocument,
  draggedBlock: ComposerBlock,
  targetBlock: ComposerBlock,
  slot: ComposerBlockMoveSlot
): ComposerResolvedMoveDestination | null {
  const context = getValidMoveContext(document, draggedBlock, targetBlock, slot)
  if (!context) {
    return null
  }

  const { parent } = context
  let draggedIndex = -1
  const siblingIds: string[] = []

  for (let index = 0; index < parent.childIds.length; index += 1) {
    const siblingId = parent.childIds[index]
    if (siblingId === undefined) {
      continue
    }

    if (siblingId === draggedBlock.id) {
      draggedIndex = index
      continue
    }

    siblingIds.push(siblingId)
  }

  const adjustedInsertIndex =
    draggedBlock.parentId === parent.id &&
    draggedIndex !== -1 &&
    draggedIndex < context.insertIndex
      ? context.insertIndex - 1
      : context.insertIndex
  const insertIndex = Math.min(adjustedInsertIndex, siblingIds.length)
  if (draggedBlock.parentId === parent.id && insertIndex === draggedIndex) {
    return null
  }

  return {
    parentId: parent.id,
    siblingIds,
    insertIndex,
    nextSiblingId: siblingIds[insertIndex] ?? null,
    previousSiblingId:
      insertIndex > 0 ? siblingIds[insertIndex - 1] ?? null : null,
  }
}

export function canDragBlock(
  document: ComposerDocument,
  block: ComposerBlock | null | undefined
) {
  return isMoveSourceAllowed(document, block)
}

export function canMoveBlock(
  document: ComposerDocument,
  draggedBlock: ComposerBlock | null | undefined,
  targetBlock: ComposerBlock | null | undefined,
  slot: ComposerBlockMoveSlot = 'after-sibling'
) {
  if (!draggedBlock || !targetBlock) {
    return false
  }

  return Boolean(getValidMoveContext(document, draggedBlock, targetBlock, slot))
}
