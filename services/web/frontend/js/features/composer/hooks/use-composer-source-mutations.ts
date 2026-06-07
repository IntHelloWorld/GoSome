import { useCallback, type MutableRefObject } from 'react'
import { FetchError, postJSON } from '@/infrastructure/fetch-json'
import { useProjectContext } from '@/shared/context/project-context'
import { clearProjectSourceDocumentCache } from '@/features/block-structure/utils/project-source-documents'
import { createComposerShortIdAllocator } from '@/features/block-structure/utils/composer-block-id-pool'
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
  formatSectionMarker,
  parseBlockEnvironmentEndMarker,
  parseBlockEnvironmentStartMarker,
  parseContentEndMarker,
  parseContentStartMarker,
  parseIncludeMarker,
  parseSectionMarker,
  scanLines,
  type SectionMarkerKind,
} from '@/features/block-structure/utils/composer-marker-lines'
import { createMutationError } from './composer-source-sync-errors'
import type {
  ComposerSourceDocumentAccess,
  ResolvedBlockSourceAccess,
} from './use-composer-source-documents'

interface ComposerSourceOpsResult {
  ok: true
  changedDocIds: string[]
  versions: Record<string, number>
}

export type ComposerSourceMutation =
  | { type: 'rename-section'; nextTitle: string }
  | { type: 'update-caption'; nextCaption: string }
  | { type: 'delete-block' }
  | { type: 'delete-section-header' }
  | {
      type: 'insert-block'
      position: 'before' | 'after'
      blockType: ComposerBlockType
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

function getInsertIdPrefix(blockType: ComposerBlockType) {
  if (blockType === COMPOSER_BLOCK_TYPE.FIGURE) {
    return 'fig'
  }
  if (blockType === COMPOSER_BLOCK_TYPE.TABLE) {
    return 'tbl'
  }
  if (blockType === COMPOSER_BLOCK_TYPE.SUBSECTION) {
    return 'subsec'
  }
  if (blockType === COMPOSER_BLOCK_TYPE.SUBSUBSECTION) {
    return 'subsubsec'
  }
  if (blockType === COMPOSER_BLOCK_TYPE.PARAGRAPH) {
    return 'para'
  }
  return 'sec'
}

function collectSourceMarkerIds(docText: string) {
  return scanLines(docText)
    .flatMap(line => [
      parseContentStartMarker(line.text)?.id,
      parseContentEndMarker(line.text)?.id,
      parseBlockEnvironmentStartMarker(line.text)?.id,
      parseBlockEnvironmentEndMarker(line.text)?.id,
      parseSectionMarker(line.text)?.id,
      parseIncludeMarker(line.text)?.id,
    ])
    .filter((id): id is string => Boolean(id))
}

function resolveInsertedSourceId(params: {
  composerDocument: ComposerDocument
  docText: string
  mutation: Extract<ComposerSourceMutation, { type: 'insert-block' }>
}) {
  const { composerDocument, docText, mutation } = params
  const allocator = createComposerShortIdAllocator([
    ...Object.values(composerDocument.blocks).map(block => block.id),
    ...Object.values(composerDocument.blocks).map(block => block.identity.id),
    ...collectSourceMarkerIds(docText),
  ])
  return allocator.claimOrAllocate(
    mutation.sourceId,
    getInsertIdPrefix(mutation.blockType)
  )
}

export function useComposerSourceMutations(params: {
  composerDocumentRef: MutableRefObject<ComposerDocument | null>
  deleteSummaryInDoc: (docId: string, paragraphId: string) => Promise<void>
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

  const buildInsertedSource = useCallback(
    (
      mutation: Extract<ComposerSourceMutation, { type: 'insert-block' }>
    ) => {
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

  const insertSourceAt = useCallback(
    (docText: string, insertAt: number, source: string) => {
      const prefix = insertAt > 0 && docText[insertAt - 1] !== '\n' ? '\n' : ''
      const suffix = insertAt < docText.length && docText[insertAt] !== '\n'
        ? '\n'
        : ''
      return (
        docText.slice(0, insertAt) +
        prefix +
        source +
        '\n' +
        suffix +
        docText.slice(insertAt)
      )
    },
    []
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
        const sourceId = resolveInsertedSourceId({
          composerDocument: latestDocument,
          docText,
          mutation,
        })
        const resolvedMutation = {
          ...mutation,
          sourceId,
        }
        let insertAt = mutation.position === 'before' ? range.from : range.to

        if (mutation.position === 'after') {
          if (latestBlock.type === COMPOSER_BLOCK_TYPE.PARAGRAPH) {
            const markerRange = expandParagraphMarkerDeletionRange(
              docText,
              range.from,
              range.to
            )
            insertAt = markerRange?.to ?? range.to
          } else if (isComposerSectionBlock(latestBlock)) {
            const sectionRange = findSectionDeletionRange(docText, latestBlock)
            insertAt = sectionRange?.to ?? range.to
          }
        }

        const insertedSource = buildInsertedSource(resolvedMutation)
        const nextDocText = insertSourceAt(docText, insertAt, insertedSource)
        const op = buildReplaceOp(docText, nextDocText)
        if (op.length === 0) {
          return {}
        }

        await postSourceOp(
          `composer-insert-block:${latestBlock.id}:${Date.now()}`,
          range.docId,
          sourceVersion,
          op
        )
        await refreshVisibleSourceDocument(range.docId, insertAt)
        await waitForDocsSaved([range.docId])

        const insertedRange =
          mutation.blockType === COMPOSER_BLOCK_TYPE.PARAGRAPH
            ? {
                docId: range.docId,
                from:
                  insertAt +
                  (insertAt > 0 && docText[insertAt - 1] !== '\n' ? 1 : 0) +
                  formatContentStartMarker(sourceId).length +
                  1,
                to:
                  insertAt +
                  (insertAt > 0 && docText[insertAt - 1] !== '\n' ? 1 : 0) +
                  formatContentStartMarker(sourceId).length +
                  1,
              }
            : undefined

        return {
          insertedRange,
          insertedSourceId: sourceId,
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
          op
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
          op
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
      insertSourceAt,
      postSourceOp,
      refreshVisibleSourceDocument,
      resolveLatestBlockSourceAccess,
      waitForDocsSaved,
    ]
  )
}
