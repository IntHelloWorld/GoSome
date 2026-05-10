import { useCallback, type MutableRefObject } from 'react'
import { FetchError, postJSON } from '@/infrastructure/fetch-json'
import { useProjectContext } from '@/shared/context/project-context'
import { clearProjectSourceDocumentCache } from '@/features/block-structure/utils/project-source-documents'
import type { ComposerBlock, ComposerDocument } from '../types/composer'
import { getComposerSourceIdentity } from '../types/composer'
import {
  buildReplaceOp,
  findSectionTitleRange,
  replaceCaptionText,
} from '../utils/composer-source-edits'
import {
  expandParagraphMarkerDeletionRange,
  findSectionDeletionRange,
} from '../utils/composer-source-ranges'
import { createMutationError } from './composer-source-sync-errors'
import type { ResolvedBlockSourceAccess } from './use-composer-source-documents'

interface ComposerSourceOpsResult {
  ok: true
  changedDocIds: string[]
  versions: Record<string, number>
}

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
  refreshVisibleSourceDocument: (docId: string, offset?: number) => Promise<void>
  resolveLatestBlockSourceAccess: (
    block: ComposerBlock
  ) => Promise<ResolvedBlockSourceAccess>
  waitForDocsSaved: (
    docIds: string[],
    expectedTexts?: Map<string, string>
  ) => Promise<void>
}) {
  const {
    composerDocumentRef,
    deleteSummaryInDoc,
    refreshVisibleSourceDocument,
    resolveLatestBlockSourceAccess,
    waitForDocsSaved,
  } = params
  const { projectId } = useProjectContext()

  const postSourceOp = useCallback(
    async (
      mutationId: string,
      docId: string,
      version: number,
      op: ReturnType<typeof buildReplaceOp>
    ) => {
      try {
        const result = await postJSON<ComposerSourceOpsResult>(
          `/project/${projectId}/composer/source-ops`,
          {
            body: {
              moveId: mutationId,
              ops: [{ docId, version, op }],
            },
          }
        )
        result.changedDocIds.forEach(changedDocId =>
          clearProjectSourceDocumentCache(projectId, changedDocId)
        )
        return result
      } catch (error) {
        if (
          error instanceof FetchError &&
          error.response?.status === 409 &&
          error.data?.code === 'version-conflict'
        ) {
          throw createMutationError(
            'version-conflict',
            'The source changed while the mutation was pending.'
          )
        }
        throw error
      }
    },
    [projectId]
  )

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

      const { access, docText, range } =
        await resolveLatestBlockSourceAccess(latestBlock)
      const sourceVersion = access.version

      if (mutation.type === 'rename-section') {
        if (
          latestBlock.type !== 'section' &&
          latestBlock.type !== 'subsection' &&
          latestBlock.type !== 'subsubsection'
        ) {
          throw new Error('This block cannot be renamed in source yet.')
        }

        const currentSource = docText.slice(range.from, range.to)
        const titleRange = findSectionTitleRange(currentSource)

        if (!titleRange) {
          throw new Error('Unable to locate the section title in source.')
        }

        const nextDocText =
          docText.slice(0, range.from + titleRange.from) +
          mutation.nextTitle +
          docText.slice(range.from + titleRange.to)
        const op = buildReplaceOp(docText, nextDocText)
        if (op.length === 0) {
          return {}
        }

        await postSourceOp(
          `composer-rename-section:${latestBlock.id}:${Date.now()}`,
          range.docId,
          sourceVersion,
          op
        )
        await refreshVisibleSourceDocument(range.docId, range.from)
        await waitForDocsSaved(
          [range.docId],
          new Map([[range.docId, nextDocText]])
        )
        return {}
      }

      if (mutation.type === 'update-caption') {
        if (latestBlock.type !== 'figure' && latestBlock.type !== 'table') {
          throw new Error('Only figure and table captions can be updated right now.')
        }

        const currentSource = docText.slice(range.from, range.to)
        const replacement = replaceCaptionText(currentSource, mutation.nextCaption)
        const nextDocText =
          docText.slice(0, range.from) + replacement + docText.slice(range.to)
        const op = buildReplaceOp(docText, nextDocText)
        if (op.length === 0) {
          return {}
        }

        await postSourceOp(
          `composer-update-caption:${latestBlock.id}:${Date.now()}`,
          range.docId,
          sourceVersion,
          op
        )
        await refreshVisibleSourceDocument(range.docId, range.from)
        await waitForDocsSaved(
          [range.docId],
          new Map([[range.docId, nextDocText]])
        )
        return {}
      }

      if (latestBlock.type === 'document') {
        throw createMutationError(
          'root-delete-forbidden',
          'The root composer document cannot be deleted.'
        )
      }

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

      const nextDocText =
        docText.slice(0, deletionRange.from) + docText.slice(deletionRange.to)
      const op = buildReplaceOp(docText, nextDocText)
      if (op.length === 0) {
        return {
          deletedRange: deletionRange,
        }
      }

      await postSourceOp(
        `composer-delete-block:${latestBlock.id}:${Date.now()}`,
        deletionRange.docId,
        sourceVersion,
        op
      )
      const sourceEntityId = getComposerSourceIdentity(latestBlock)?.id ?? null
      if (sourceEntityId) {
        try {
          await deleteSummaryInDoc(deletionRange.docId, sourceEntityId)
        } catch (error) {
          console.error('[ComposerSourceSync] Failed to delete summary:', error)
        }
      }
      await refreshVisibleSourceDocument(deletionRange.docId, deletionRange.from)
      await waitForDocsSaved(
        [deletionRange.docId],
        new Map([[deletionRange.docId, nextDocText]])
      )
      return {
        deletedRange: deletionRange,
      }
    },
    [
      composerDocumentRef,
      deleteSummaryInDoc,
      postSourceOp,
      refreshVisibleSourceDocument,
      resolveLatestBlockSourceAccess,
      waitForDocsSaved,
    ]
  )
}
