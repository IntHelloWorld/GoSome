import { useCallback, type MutableRefObject } from 'react'
import { FetchError, postJSON } from '@/infrastructure/fetch-json'
import { useProjectContext } from '@/shared/context/project-context'
import { clearProjectSourceDocumentCache } from '@/features/block-structure/project'
import {
  COMPOSER_BLOCK_TYPE,
  getComposerSourceIdentity,
  isComposerCaptionBlock,
  isComposerFileBlock,
  isComposerRootBlock,
  isComposerSectionBlock,
  type ComposerBlock,
  type ComposerBlockType,
  type ComposerDocument,
} from '../types/composer'
import type { ComposerHistoryOrigin } from '../types/history-origin'
import {
  buildReplaceOp,
  findSectionTitleRange,
  replaceCaptionText,
} from '../utils/composer-source-edits'
import {
  expandParagraphMarkerDeletionRange,
  findSectionDeletionRange,
  findSectionHeaderDeletionRange,
} from '../utils/composer-source-ranges'
import {
  formatBlockEnvironmentEndMarker,
  formatBlockEnvironmentStartMarker,
  formatContentEndMarker,
  formatContentStartMarker,
  formatIncludeMarker,
  formatSectionMarker,
  type SectionMarkerKind,
  findIncludedFileMarkerById,
} from '@/features/block-structure/markers'
import { createMutationError } from './composer-source-sync-errors'
import type {
  ComposerSourceDocumentAccess,
  ResolvedBlockSourceAccess,
} from './use-composer-source-documents'
import type { ComposerInsertBlockKind } from '../types/composer'

interface ComposerSourceOpsResult {
  ok: true
  changedDocIds: string[]
  versions: Record<string, number>
  allocatedIds: Record<string, string>
}

export type ComposerSourceMutation =
  | { type: 'rename-section'; nextTitle: string }
  | { type: 'update-caption'; nextCaption: string }
  | { type: 'delete-block' }
  | { type: 'delete-section-header' }
  | {
      type: 'insert-block'
      position: 'before' | 'after'
      blockType: ComposerInsertBlockKind
      sourceId: string
      content: string
      figure?: {
        path: string
        isSvg: boolean
        width: number | undefined
        includeCaption: boolean
        includeLabel: boolean
      }
      table?: {
        columns: number
        rows: number
      }
    }

export interface ComposerMutationResult {
  deletedRange?: {
    docId: string
    from: number
    to: number
  }
  insertedRange?: {
    docId: string
    from: number
    to: number
  }
  insertedSourceId?: string
  needsStructureRefetch?: boolean
}

function hasSameBlockIdentity(current: ComposerBlock, expected: ComposerBlock) {
  return (
    current.type === expected.type &&
    current.identity.kind === expected.identity.kind &&
    current.identity.id === expected.identity.id
  )
}

function getInsertedSectionSource(params: {
  blockType: ComposerBlockType
  sourceId: string
  content: string
}) {
  const { blockType, sourceId, content } = params
  let sectionCommand = 'section'
  let markerKind: SectionMarkerKind = 'sec'

  if (blockType === COMPOSER_BLOCK_TYPE.SUBSECTION) {
    sectionCommand = 'subsection'
    markerKind = 'subsec'
  } else if (blockType === COMPOSER_BLOCK_TYPE.SUBSUBSECTION) {
    sectionCommand = 'subsubsection'
    markerKind = 'subsubsec'
  }

  return [
    `\\${sectionCommand}{${content}}`,
    formatSectionMarker(sourceId, markerKind),
  ].join('\n')
}

function getBlockBoundaryPrefix(docText: string, insertAt: number) {
  if (insertAt === 0) {
    return ''
  }
  if (docText[insertAt - 1] !== '\n') {
    return '\n\n'
  }
  return insertAt > 1 && docText[insertAt - 2] === '\n' ? '' : '\n'
}

function getBlockBoundarySuffix(docText: string, insertAt: number) {
  if (insertAt === docText.length) {
    return '\n'
  }
  if (docText[insertAt] !== '\n') {
    return '\n\n'
  }
  return insertAt + 1 < docText.length && docText[insertAt + 1] === '\n'
    ? ''
    : '\n'
}

function insertSourceAt(docText: string, insertAt: number, source: string) {
  return (
    docText.slice(0, insertAt) +
    getBlockBoundaryPrefix(docText, insertAt) +
    source +
    getBlockBoundarySuffix(docText, insertAt) +
    docText.slice(insertAt)
  )
}

export function useComposerSourceMutations(params: {
  composerDocumentRef: MutableRefObject<ComposerDocument | null>
  deleteSummaryInDoc: (
    docId: string,
    paragraphId: string,
    options?: { origin?: ComposerHistoryOrigin }
  ) => Promise<void>
  refreshVisibleSourceDocument: (
    docId: string,
    offset?: number
  ) => Promise<void>
  resolveLatestBlockSourceAccess: (
    block: ComposerBlock
  ) => Promise<ResolvedBlockSourceAccess>
  ensureSourceDocumentAccess: (
    docId: string,
    offset?: number
  ) => Promise<ComposerSourceDocumentAccess>
  waitForDocsSaved: (docIds: string[]) => Promise<void>
}) {
  const {
    composerDocumentRef,
    deleteSummaryInDoc,
    refreshVisibleSourceDocument,
    resolveLatestBlockSourceAccess,
    ensureSourceDocumentAccess,
    waitForDocsSaved,
  } = params
  const { projectId } = useProjectContext()

  const postSourceOp = useCallback(
    async (
      mutationId: string,
      docId: string,
      version: number,
      op: ReturnType<typeof buildReplaceOp>,
      origin?: ComposerHistoryOrigin
    ) => {
      try {
        const result = await postJSON<ComposerSourceOpsResult>(
          `/project/${projectId}/composer/source-ops`,
          {
            body: {
              moveId: mutationId,
              ...(origin ? { origin } : {}),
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

  const buildInsertedSource = useCallback(
    (
      mutation: Extract<ComposerSourceMutation, { type: 'insert-block' }>
    ) => {
      if (mutation.blockType === 'include') {
        return [
          `\\input{${mutation.content}}`,
          formatIncludeMarker(mutation.sourceId),
        ].join('\n')
      }

      if (mutation.blockType === COMPOSER_BLOCK_TYPE.PARAGRAPH) {
        return [
          formatContentStartMarker(mutation.sourceId),
          '',
          formatContentEndMarker(mutation.sourceId),
        ].join('\n')
      }

      if (mutation.blockType === COMPOSER_BLOCK_TYPE.FIGURE) {
        if (!mutation.figure) {
          throw new Error('Cannot insert figure without figure data.')
        }

        const widthArgument =
          mutation.figure.width !== undefined
            ? `[width=${mutation.figure.width}\\linewidth]`
            : ''
        const caption = mutation.figure.includeCaption
          ? `\n\t\\caption{${mutation.content || 'Enter Caption'}}`
          : ''
        const label = mutation.figure.includeLabel
          ? '\n\t\\label{fig:placeholder}'
          : ''
        const graphicsCommand = mutation.figure.isSvg
          ? 'includesvg'
          : 'includegraphics'
        return [
          formatBlockEnvironmentStartMarker(mutation.sourceId, 'figure'),
          '\\begin{figure}',
          '\t\\centering',
          `\t\\${graphicsCommand}${widthArgument}{${mutation.figure.path}}${caption}${label}`,
          '\\end{figure}',
          formatBlockEnvironmentEndMarker(mutation.sourceId, 'figure'),
        ].join('\n')
      }

      if (mutation.blockType === COMPOSER_BLOCK_TYPE.TABLE) {
        if (!mutation.table) {
          throw new Error('Cannot insert table without table dimensions.')
        }

        const columns = mutation.table.columns
        const rows = mutation.table.rows
        const tableRows = Array.from({ length: rows }, () =>
          `\t\t${Array.from({ length: columns }, () => '').join(' & ')}\\\\`
        )

        return [
          formatBlockEnvironmentStartMarker(mutation.sourceId, 'table'),
          '\\begin{table}',
          '\t\\centering',
          `\t\\begin{tabular}{${'c'.repeat(columns)}}`,
          ...tableRows,
          '\t\\end{tabular}',
          `\t\\caption{${mutation.content || 'Caption'}}`,
          '\t\\label{tab:placeholder}',
          '\\end{table}',
          formatBlockEnvironmentEndMarker(mutation.sourceId, 'table'),
        ].join('\n')
      }

      return getInsertedSectionSource({
        blockType: mutation.blockType,
        sourceId: mutation.sourceId,
        content: mutation.content,
      })
    },
    []
  )

  return useCallback(
    async (
      block: ComposerBlock,
      mutation: ComposerSourceMutation,
      options: { origin?: ComposerHistoryOrigin } = {}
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

      if (mutation.type === 'insert-block') {
        const resolveFileAccess = async () => {
          if (
            !isComposerFileBlock(latestBlock) ||
            latestBlock.sourceLinks.length > 0 ||
            !latestBlock.docId
          ) {
            return null
          }

          const access = await ensureSourceDocumentAccess(latestBlock.docId)
          return {
            access,
            docText: access.text,
            range: {
              docId: latestBlock.docId,
              from: 0,
              to: access.text.length,
            },
          }
        }

        const resolved =
          (await resolveFileAccess()) ??
          (await resolveLatestBlockSourceAccess(latestBlock))
        const { access, docText, range } = resolved
        const sourceVersion = access.version
        const sourceId = mutation.sourceId
        const resolvedMutation = {
          ...mutation,
          sourceId,
        }
        let insertAt = mutation.position === 'before' ? range.from : range.to

        if (latestBlock.type === COMPOSER_BLOCK_TYPE.PARAGRAPH) {
          const markerRange = expandParagraphMarkerDeletionRange(
            docText,
            range.from,
            range.to
          )
          insertAt =
            mutation.position === 'before'
              ? (markerRange?.from ?? range.from)
              : (markerRange?.to ?? range.to)
        } else if (
          mutation.position === 'after' &&
          isComposerSectionBlock(latestBlock)
        ) {
          const sectionRange = findSectionDeletionRange(docText, latestBlock)
          insertAt = sectionRange?.to ?? range.to
        }

        const insertedSource = buildInsertedSource(resolvedMutation)
        const insertedSourceFrom =
          insertAt + getBlockBoundaryPrefix(docText, insertAt).length
        const nextDocText = insertSourceAt(docText, insertAt, insertedSource)
        const op = buildReplaceOp(docText, nextDocText)
        if (op.length === 0) {
          return {}
        }

        const sourceOpResult = await postSourceOp(
          `composer-insert-block:${latestBlock.id}:${Date.now()}`,
          range.docId,
          sourceVersion,
          op,
          options.origin
        )
        const insertedSourceId = sourceOpResult.allocatedIds[sourceId]
        if (!insertedSourceId) {
          throw new Error('Composer source op did not allocate a block id.')
        }
        await refreshVisibleSourceDocument(range.docId, insertAt)
        await waitForDocsSaved([range.docId])

        const insertedRange =
          mutation.blockType === COMPOSER_BLOCK_TYPE.PARAGRAPH
            ? {
                docId: range.docId,
                from:
                  insertedSourceFrom +
                  formatContentStartMarker(insertedSourceId).length +
                  1,
                to:
                  insertedSourceFrom +
                  formatContentStartMarker(insertedSourceId).length +
                  1,
              }
            : undefined

        return {
          insertedRange,
          insertedSourceId,
          needsStructureRefetch: true,
        }
      }

      const { access, docText, range } =
        await resolveLatestBlockSourceAccess(latestBlock)
      const sourceVersion = access.version

      if (mutation.type === 'rename-section') {
        if (!isComposerSectionBlock(latestBlock)) {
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
          op,
          options.origin
        )
        await refreshVisibleSourceDocument(range.docId, range.from)
        await waitForDocsSaved([range.docId])
        return {}
      }

      if (mutation.type === 'update-caption') {
        if (!isComposerCaptionBlock(latestBlock)) {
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
          op,
          options.origin
        )
        await refreshVisibleSourceDocument(range.docId, range.from)
        await waitForDocsSaved([range.docId])
        return {}
      }

      if (isComposerRootBlock(latestBlock)) {
        throw createMutationError(
          'root-delete-forbidden',
          'The root composer document cannot be deleted.'
        )
      }

      const markerDeletionRange =
        latestBlock.type === COMPOSER_BLOCK_TYPE.PARAGRAPH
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
      } else if (isComposerSectionBlock(latestBlock)) {
        const sectionDeletionRange =
          mutation.type === 'delete-section-header'
            ? findSectionHeaderDeletionRange(docText, latestBlock)
            : findSectionDeletionRange(docText, latestBlock)
        if (!sectionDeletionRange) {
          throw new Error('Unable to determine the section deletion range in source.')
        }
        deletionRange = sectionDeletionRange
      } else if (isComposerFileBlock(latestBlock)) {
        if (latestBlock.identity.kind !== 'include') {
          throw new Error('Top-level Composer file blocks cannot be deleted.')
        }

        const includeRange = findIncludedFileMarkerById(
          docText,
          latestBlock.identity.id
        )
        if (!includeRange) {
          throw new Error('Unable to determine the include deletion range in source.')
        }
        deletionRange = {
          docId: range.docId,
          from: includeRange.from,
          to: includeRange.to,
        }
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
        op,
        options.origin
      )
      const sourceEntityId = getComposerSourceIdentity(latestBlock)?.id ?? null
      if (sourceEntityId) {
        try {
          await deleteSummaryInDoc(deletionRange.docId, sourceEntityId, {
            origin: options.origin,
          })
        } catch (error) {
          console.error('[ComposerSourceSync] Failed to delete summary:', error)
        }
      }
      await refreshVisibleSourceDocument(
        deletionRange.docId,
        deletionRange.from
      )
      await waitForDocsSaved([deletionRange.docId])
      return {
        deletedRange: deletionRange,
      }
    },
    [
      composerDocumentRef,
      deleteSummaryInDoc,
      buildInsertedSource,
      ensureSourceDocumentAccess,
      postSourceOp,
      refreshVisibleSourceDocument,
      resolveLatestBlockSourceAccess,
      waitForDocsSaved,
    ]
  )
}
