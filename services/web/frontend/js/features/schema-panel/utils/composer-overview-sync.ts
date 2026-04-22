import type { ComposerBlock } from '@/features/composer/types/composer'

export function getComposerOverviewEntryTargetId(
  docId: string,
  paragraphId: string
) {
  return `${docId}:${paragraphId}`
}

export function getComposerOverviewSectionTargetId(
  docId: string,
  sectionId: string
) {
  return `${docId}:section:${sectionId}`
}

export function getComposerOverviewBlockTargetId(
  block: ComposerBlock
): string | null {
  if (
    (block.type === 'section' || block.type === 'subsection') &&
    block.docId &&
    block.sourceEntityId
  ) {
    return getComposerOverviewSectionTargetId(block.docId, block.sourceEntityId)
  }

  const sourceLink = block.sourceLinks[0]
  if (!sourceLink?.docId || !sourceLink.sourceEntityId) {
    return null
  }

  return getComposerOverviewEntryTargetId(
    sourceLink.docId,
    sourceLink.sourceEntityId
  )
}
