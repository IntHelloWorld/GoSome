import type { ComposerBlock } from '@/features/composer/types/composer'

export function getComposerOverviewEntryTargetId(
  docId: string,
  paragraphId: string
) {
  return `${docId}:${paragraphId}`
}

export function getComposerOverviewSectionTargetId(
  docId: string,
  from: number
) {
  return `${docId}:section:${from}`
}

export function getComposerOverviewBlockTargetId(
  block: ComposerBlock
): string | null {
  if (
    (block.type === 'section' || block.type === 'subsection') &&
    block.docId &&
    typeof block.from === 'number'
  ) {
    return getComposerOverviewSectionTargetId(block.docId, block.from)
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
