import { findContentRegions } from '@/features/block-structure/utils/paragraph-markers'
import {
  isBlockEnvironmentEndMarker,
  isBlockEnvironmentStartMarker,
  isContentEndMarker,
  isContentStartMarker,
} from '@/features/block-structure/utils/composer-marker-lines'
import { findSectionMarkerById } from '@/features/block-structure/utils/section-markers'
import {
  COMPOSER_BLOCK_TYPE,
  getComposerSourceIdentity,
  isComposerContentBlock,
  isComposerFileBlock,
  isComposerSectionBlock,
  type ComposerBlock,
  type ComposerDocument,
} from '../types/composer'
import {
  type ComposerBlockMoveSlot,
  getFileHostDocId,
  resolveMoveDestination,
} from './composer-block-move'
import {
  extractLatexStructure,
  parseLatex,
} from '@/features/block-structure'

export interface BlockSourceIdentity {
  docId: string
  sourceEntityId: string | null
  blockType: ComposerBlock['type']
}

export interface ComposerSourceRange {
  docId: string
  from: number
  to: number
}

function getPrimarySourceLink(block: ComposerBlock) {
  return block.sourceLinks[0] ?? null
}

export function getStoredSourceRange(
  block: ComposerBlock
): ComposerSourceRange | null {
  const link = getPrimarySourceLink(block)
  if (!link || link.from === undefined || link.to === undefined) {
    return null
  }
  return {
    docId: link.docId,
    from: link.from,
    to: link.to,
  }
}

function getCurrentBlockDocId(block: ComposerBlock) {
  if (isComposerFileBlock(block)) {
    return getFileHostDocId(block)
  }

  return block.docId ?? getPrimarySourceLink(block)?.docId ?? null
}

export function getBlockSourceIdentity(
  block: ComposerBlock
): BlockSourceIdentity | null {
  const docId = getCurrentBlockDocId(block)
  if (!docId) {
    return null
  }

  return {
    docId,
    sourceEntityId: getComposerSourceIdentity(block)?.id ?? null,
    blockType: block.type,
  }
}

function getLineStart(text: string, index: number) {
  return text.lastIndexOf('\n', Math.max(0, index - 1)) + 1
}

function getLineEnd(text: string, index: number) {
  const nextLineBreak = text.indexOf('\n', index)
  return nextLineBreak === -1 ? text.length : nextLineBreak
}

export function expandParagraphMarkerDeletionRange(
  docText: string,
  from: number,
  to: number
) {
  const markerLineEnd = Math.max(0, from - 1)
  const markerLineStart = getLineStart(docText, markerLineEnd)
  const markerLine = docText.slice(markerLineStart, markerLineEnd)

  const endMarkerLineStart = Math.min(docText.length, to + 1)
  const endMarkerLineEnd = getLineEnd(docText, endMarkerLineStart)
  const endMarkerLine = docText.slice(endMarkerLineStart, endMarkerLineEnd)

  if (
    (!isContentStartMarker(markerLine) &&
      !isBlockEnvironmentStartMarker(markerLine)) ||
    (!isContentEndMarker(endMarkerLine) &&
      !isBlockEnvironmentEndMarker(endMarkerLine))
  ) {
    return null
  }

  let deleteFrom = markerLineStart
  let deleteTo = endMarkerLineEnd

  if (docText[deleteTo] === '\n') {
    deleteTo += 1
  }

  return {
    from: deleteFrom,
    to: deleteTo,
  }
}

export function resolveParagraphRangeFromIdentity(
  docText: string,
  identity: BlockSourceIdentity | null
): ComposerSourceRange | null {
  if (
    !identity?.sourceEntityId ||
    (identity.blockType !== COMPOSER_BLOCK_TYPE.PARAGRAPH &&
      identity.blockType !== COMPOSER_BLOCK_TYPE.FIGURE &&
      identity.blockType !== COMPOSER_BLOCK_TYPE.TABLE)
  ) {
    return null
  }

  const region = findContentRegions(docText).find(
    region => region.id === identity.sourceEntityId
  )
  if (!region) {
    return null
  }

  return {
    docId: identity.docId,
    from: region.from,
    to: region.to,
  }
}

export function resolveSectionRangeFromIdentity(
  docText: string,
  identity: BlockSourceIdentity | null
) {
  if (
    !identity ||
    !identity.sourceEntityId ||
    (identity.blockType !== COMPOSER_BLOCK_TYPE.SECTION &&
      identity.blockType !== COMPOSER_BLOCK_TYPE.SUBSECTION &&
      identity.blockType !== COMPOSER_BLOCK_TYPE.SUBSUBSECTION)
  ) {
    return null
  }

  if (!findSectionMarkerById(docText, identity.sourceEntityId)) {
    return null
  }

  return resolveMarkedSectionSpan(docText, identity.sourceEntityId)
}

function resolveMarkedSectionSpan(docText: string, markerId: string) {
  const { sections } = extractLatexStructure({
    text: docText,
    tree: parseLatex(docText),
  })
  const matchedSection = sections.find(section => section.id === markerId)

  if (!matchedSection) {
    return null
  }

  return matchedSection
}

export function findSectionDeletionRange(
  docText: string,
  block: ComposerBlock
): ComposerSourceRange | null {
  if (
    !isComposerSectionBlock(block)
  ) {
    return null
  }

  const identity = getBlockSourceIdentity(block)
  if (!identity || !identity.sourceEntityId) {
    return null
  }

  // The section marker identifies which section we are editing; the parsed
  // section tree is only used to compute the full span to the next peer/parent.
  const currentSection = resolveSectionRangeFromIdentity(docText, identity)
  if (!currentSection) {
    return null
  }

  const { sections } = extractLatexStructure({
    text: docText,
    tree: parseLatex(docText),
  })

  const nextSection = sections.find(
    section =>
      section.from > currentSection.from && section.level <= currentSection.level
  )

  return {
    docId: identity.docId,
    from: currentSection.from,
    to: nextSection?.from ?? docText.length,
  }
}

export function findSectionHeaderDeletionRange(
  docText: string,
  block: ComposerBlock
): ComposerSourceRange | null {
  if (!isComposerSectionBlock(block)) {
    return null
  }

  const identity = getBlockSourceIdentity(block)
  if (!identity?.sourceEntityId) {
    return null
  }

  const sectionRange = resolveSectionRangeFromIdentity(docText, identity)
  const markerRange = findSectionMarkerById(docText, identity.sourceEntityId)
  if (!sectionRange || !markerRange) {
    return null
  }

  const deleteFrom = Math.min(sectionRange.from, markerRange.from)
  let deleteTo = Math.max(sectionRange.to, markerRange.to)

  if (docText[deleteTo] === '\n') {
    deleteTo += 1
  }

  return {
    docId: identity.docId,
    from: deleteFrom,
    to: deleteTo,
  }
}

function findCurrentFileIncludeRange(
  docText: string,
  block: ComposerBlock
): ComposerSourceRange | null {
  const identity = getBlockSourceIdentity(block)
  const storedRange = getStoredSourceRange(block)

  if (
    !identity ||
    !isComposerFileBlock(block) ||
    !storedRange ||
    storedRange.docId !== identity.docId ||
    storedRange.from < 0 ||
    storedRange.to < storedRange.from ||
    storedRange.to > docText.length
  ) {
    return null
  }

  return storedRange
}

export function resolveCurrentBlockSourceRange(
  docText: string,
  block: ComposerBlock
): ComposerSourceRange | null {
  const identity = getBlockSourceIdentity(block)
  if (!identity) {
    return null
  }

  switch (block.type) {
    case COMPOSER_BLOCK_TYPE.FILE:
      return findCurrentFileIncludeRange(docText, block)

    case COMPOSER_BLOCK_TYPE.PARAGRAPH:
    case COMPOSER_BLOCK_TYPE.FIGURE:
    case COMPOSER_BLOCK_TYPE.TABLE:
      return resolveParagraphRangeFromIdentity(docText, identity)

    case COMPOSER_BLOCK_TYPE.SECTION:
    case COMPOSER_BLOCK_TYPE.SUBSECTION:
    case COMPOSER_BLOCK_TYPE.SUBSUBSECTION: {
      const sectionRange = resolveSectionRangeFromIdentity(docText, identity)
      if (!sectionRange) {
        return null
      }

      return {
        docId: identity.docId,
        from: sectionRange.from,
        to: sectionRange.to,
      }
    }

    case COMPOSER_BLOCK_TYPE.ROOT:
      return null

    default:
      return null
  }
}

export function getExpandedBlockRange(
  docText: string,
  block: ComposerBlock
): ComposerSourceRange | null {
  const sourceRange = resolveCurrentBlockSourceRange(docText, block)
  if (!sourceRange) {
    return null
  }

  if (isComposerContentBlock(block)) {
    const markerRange = expandParagraphMarkerDeletionRange(
      docText,
      sourceRange.from,
      sourceRange.to
    )

    if (markerRange) {
      return {
        docId: sourceRange.docId,
        from: markerRange.from,
        to: markerRange.to,
      }
    }
  }

  if (isComposerSectionBlock(block)) {
    return findSectionDeletionRange(docText, block)
  }

  return sourceRange
}

export function getMovableBlockRange(
  docText: string,
  block: ComposerBlock
): ComposerSourceRange | null {
  if (isComposerFileBlock(block)) {
    return resolveCurrentBlockSourceRange(docText, block)
  }

  return getExpandedBlockRange(docText, block)
}

export function resolveTargetInsertAt(
  document: ComposerDocument,
  docText: string,
  draggedBlock: ComposerBlock,
  targetBlock: ComposerBlock,
  slot: ComposerBlockMoveSlot
) {
  const destination = resolveMoveDestination(
    document,
    draggedBlock,
    targetBlock,
    slot
  )
  if (!destination) {
    return null
  }

  const nextSibling = destination.nextSiblingId
    ? document.blocks[destination.nextSiblingId]
    : null
  if (nextSibling) {
    const nextSiblingRange = getExpandedBlockRange(docText, nextSibling)
    return nextSiblingRange?.from ?? null
  }

  const previousSibling = destination.previousSiblingId
    ? document.blocks[destination.previousSiblingId]
    : null
  if (previousSibling) {
    const previousSiblingRange = getExpandedBlockRange(docText, previousSibling)
    return previousSiblingRange?.to ?? null
  }

  const destinationParent = document.blocks[destination.parentId]
  if (!destinationParent) {
    return null
  }

  if (slot === 'first-child') {
    if (isComposerFileBlock(destinationParent)) {
      return 0
    }

    if (
      isComposerSectionBlock(destinationParent)
    ) {
      const identity = getBlockSourceIdentity(destinationParent)
      if (!identity?.sourceEntityId) {
        return null
      }

      const markerRange = findSectionMarkerById(docText, identity.sourceEntityId)
      return markerRange?.to ?? null
    }
  }

  if (isComposerFileBlock(destinationParent)) {
    return docText.length
  }

  const parentRange = getExpandedBlockRange(docText, destinationParent)
  return parentRange?.to ?? null
}

export function resolveMoveTargetContext(
  document: ComposerDocument,
  draggedBlock: ComposerBlock,
  targetBlock: ComposerBlock,
  slot: ComposerBlockMoveSlot
) {
  const destination = resolveMoveDestination(
    document,
    draggedBlock,
    targetBlock,
    slot
  )

  if (!destination) {
    return null
  }

  const destinationParent = document.blocks[destination.parentId]
  if (!destinationParent) {
    return null
  }

  const targetDocId =
    isComposerFileBlock(destinationParent)
      ? destinationParent.docId ?? null
      : destinationParent.docId ?? getFileHostDocId(destinationParent)

  if (!targetDocId) {
    return null
  }

  return {
    destination,
    destinationParent,
    targetDocId,
  }
}
