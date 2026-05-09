import { useCallback, type MutableRefObject } from 'react'
import type { ComposerBlock, ComposerDocument } from '../types/composer'
import { getComposerSourceIdentity } from '../types/composer'
import {
  dispatchSourceChange,
  findSectionTitleRange,
  replaceCaptionText,
} from '../utils/composer-source-edits'
import {
  expandParagraphMarkerDeletionRange,
  findSectionDeletionRange,
} from '../utils/composer-source-ranges'
import { createMutationError } from './composer-source-sync-errors'
import type { ResolvedBlockSourceContext } from './use-composer-source-documents'

export type ComposerSourceMutation =
  | { type: 'rename-section'; nextTitle: string }
  | { type: 'update-caption'; nextCaption: string }
  | { type: 'delete-block' }

export interface ComposerMutationResult {
  deletedRange?: {
    docId: string
    from: number
    to: number
  }
  needsStructureRefetch?: boolean
}

function hasSameBlockIdentity(current: ComposerBlock, expected: ComposerBlock) {
  return (
    current.type === expected.type &&
    current.identity.kind === expected.identity.kind &&
    current.identity.id === expected.identity.id
  )
}

export function useComposerSourceMutations(params: {
  composerDocumentRef: MutableRefObject<ComposerDocument | null>
  deleteSummaryInDoc: (docId: string, paragraphId: string) => Promise<void>
  resolveLatestBlockSourceContext: (
    block: ComposerBlock
  ) => Promise<ResolvedBlockSourceContext>
  waitForDocsSaved: (
    docIds: string[],
    expectedTexts?: Map<string, string>
  ) => Promise<void>
}) {
  const {
    composerDocumentRef,
    deleteSummaryInDoc,
    resolveLatestBlockSourceContext,
    waitForDocsSaved,
  } = params

  return useCallback(
    async (
      block: ComposerBlock,
      mutation: ComposerSourceMutation
    ): Promise<ComposerMutationResult> => {
      const latestDocument = composerDocumentRef.current
      if (!latestDocument) {
        throw createMutationError(
          'document-not-ready',
          'Composer document is not ready.'
        )
      }

      const latestBlock = latestDocument.blocks[block.id]
      if (!latestBlock) {
        throw createMutationError(
          'block-missing',
          'This block no longer exists in the composer document.'
        )
      }

      if (!hasSameBlockIdentity(latestBlock, block)) {
        throw createMutationError(
          'block-identity-changed',
          'This block changed while the command was pending.'
        )
      }

      const { view: activeView, range } =
        await resolveLatestBlockSourceContext(latestBlock)

      if (mutation.type === 'rename-section') {
        if (
          latestBlock.type !== 'section' &&
          latestBlock.type !== 'subsection' &&
          latestBlock.type !== 'subsubsection'
        ) {
          throw new Error('This block cannot be renamed in source yet.')
        }

        const currentSource = activeView.state.doc.sliceString(range.from, range.to)
        const titleRange = findSectionTitleRange(currentSource)

        if (!titleRange) {
          throw new Error('Unable to locate the section title in source.')
        }

        dispatchSourceChange(
          activeView,
          range.from + titleRange.from,
          range.from + titleRange.to,
          mutation.nextTitle
        )
        await waitForDocsSaved([range.docId])
        return {}
      }

      if (mutation.type === 'update-caption') {
        if (latestBlock.type !== 'figure' && latestBlock.type !== 'table') {
          throw new Error('Only figure and table captions can be updated right now.')
        }

        const currentSource = activeView.state.doc.sliceString(range.from, range.to)
        const replacement = replaceCaptionText(currentSource, mutation.nextCaption)

        dispatchSourceChange(activeView, range.from, range.to, replacement)
        await waitForDocsSaved([range.docId])
        return {}
      }

      if (latestBlock.type === 'document') {
        throw createMutationError(
          'root-delete-forbidden',
          'The root composer document cannot be deleted.'
        )
      }

      const docText = activeView.state.doc.toString()
      const markerDeletionRange =
        latestBlock.type === 'paragraph'
          ? expandParagraphMarkerDeletionRange(docText, range.from, range.to)
          : null
      const baseDeletionRange = {
        docId: range.docId,
        from: range.from,
        to: range.to,
      }
      let deletionRange = baseDeletionRange

      if (markerDeletionRange) {
        deletionRange = {
          ...baseDeletionRange,
          ...markerDeletionRange,
        }
      } else if (
        latestBlock.type === 'section' ||
        latestBlock.type === 'subsection' ||
        latestBlock.type === 'subsubsection'
      ) {
        const sectionDeletionRange = findSectionDeletionRange(docText, latestBlock)
        if (!sectionDeletionRange) {
          throw new Error('Unable to determine the section deletion range in source.')
        }
        deletionRange = sectionDeletionRange
      }

      const sourceEntityId = getComposerSourceIdentity(latestBlock)?.id ?? null
      if (sourceEntityId) {
        try {
          await deleteSummaryInDoc(range.docId, sourceEntityId)
        } catch (error) {
          console.error('[ComposerSourceSync] Failed to delete summary:', error)
        }
      }

      dispatchSourceChange(activeView, deletionRange.from, deletionRange.to, '')
      await waitForDocsSaved([deletionRange.docId])
      return {
        deletedRange: deletionRange,
      }
    },
    [
      composerDocumentRef,
      deleteSummaryInDoc,
      resolveLatestBlockSourceContext,
      waitForDocsSaved,
    ]
  )
}
