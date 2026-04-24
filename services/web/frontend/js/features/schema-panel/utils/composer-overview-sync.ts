import type { ComposerBlock } from '@/features/composer/types/composer'
import {
  getComposerSourceIdentity,
} from '@/features/composer/types/composer'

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
  const identity = getComposerSourceIdentity(block)
  const docId = block.docId ?? null
  if (!docId || !identity) {
    return null
  }

  if (identity.kind === 'section') {
    return getComposerOverviewSectionTargetId(docId, identity.id)
  }

  return getComposerOverviewEntryTargetId(docId, identity.id)
}
