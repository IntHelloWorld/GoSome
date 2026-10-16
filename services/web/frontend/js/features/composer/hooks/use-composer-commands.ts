import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectStructureContext } from '@/features/block-structure'
import type { DocExtraction } from '@/features/block-structure'
import { syncDelete } from '@/features/file-tree/util/sync-mutation'
import { useProjectContext } from '@/shared/context/project-context'
import {
  COMPOSER_BLOCK_TYPE,
  isComposerFileBlock,
  isComposerSectionBlock,
  type ComposerInsertBlockKind,
  type ComposerBlock,
  type ComposerDocument,
} from '../types/composer'
import type { ComposerMoveIntent, ComposerMovePlan } from '../types/composer-move'
import {
  getComposerIdentityId,
  getComposerSourceIdentity,
} from '../types/composer'
import type { ComposerBlockMoveSlot } from '../utils/composer-block-move'
import type { ComposerHistoryOrigin } from '../types/history-origin'
import type { ComposerSummarySyncStatus } from '../types/composer-summary'
import type {
  ComposerMutationErrorCode,
  ComposerMutationResult,
  ComposerSourceMutation,
  ComposerMutationError,
} from './use-composer-source-sync'

type ComposerCommandBase = {
  origin?: ComposerHistoryOrigin
}

export type ComposerCommand =
  | {
      type: 'rename-section'
      blockId: string
      nextTitle: string
    } & ComposerCommandBase
  | {
      type: 'update-caption'
      blockId: string
      nextCaption: string
    } & ComposerCommandBase
  | {
      type: 'update-summary'
      blockId: string
      nextSummary: string
    } & ComposerCommandBase
  | {
      type: 'delete-summary'
      blockId: string
    } & ComposerCommandBase
  | {
      type: 'patch-block'
      blockId: string
      patch: Partial<ComposerBlock>
    } & ComposerCommandBase
  | {
      type: 'delete-block'
      blockId: string
      deleteIncludedFile?: boolean
    } & ComposerCommandBase
  | {
      type: 'delete-file'
      blockId: string
    } & ComposerCommandBase
  | {
      type: 'delete-section-header'
      blockId: string
    } & ComposerCommandBase
  | {
      type: 'move-block'
      draggedBlockId: string
      targetBlockId: string
      slot: ComposerBlockMoveSlot
      expectedDraggedParentId: string | null
      expectedTargetParentId: string | null
    } & ComposerCommandBase
  | {
      type: 'insert-block'
      targetBlockId: string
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
    } & ComposerCommandBase

export type ComposerCommandResult =
  | {
      ok: true
      insertedBlockId?: string
      document?: ComposerDocument
    }
  | {
      ok: false
      error: string
    }

type ApplyComposerSourceMutation = (
  block: ComposerBlock,
  mutation: ComposerSourceMutation,
  options?: { origin?: ComposerHistoryOrigin }
) => Promise<ComposerMutationResult>
type ApplyComposerMoveIntent = (
  intent: ComposerMoveIntent,
  documentSnapshot?: ComposerDocument,
  options?: { origin?: ComposerHistoryOrigin }
) => Promise<{
  plan: ComposerMovePlan
  mutationResult: ComposerMutationResult
}>
type MigrateSummariesToDoc = (
  sourceDocId: string,
  targetDocId: string,
  paragraphIds: string[],
  options?: { origin?: ComposerHistoryOrigin }
) => Promise<void>
type CreateSummary = (params: {
  docId?: string
  paragraphId: string
  summary: string
  syncStatus?: Exclude<ComposerSummarySyncStatus, 'empty'>
  origin?: ComposerHistoryOrigin
}) => Promise<void>

function collectSubtreeParagraphIds(
  document: ComposerDocument,
  rootBlockId: string
) {
  const paragraphIds: string[] = []
  const visit = (blockId: string) => {
    const block = document.blocks[blockId]
    if (!block) {
      return
    }

    const paragraphId = getComposerIdentityId(block, 'paragraph')
    if (paragraphId) {
      paragraphIds.push(paragraphId)
    }

    block.childIds.forEach(visit)
  }

  visit(rootBlockId)
  return paragraphIds
}

function getCommandErrorMessage(
  code: ComposerMutationErrorCode,
  fallback: string
) {
  switch (code) {
    case 'document-not-ready':
      return 'Composer document is still loading.'
    case 'block-missing':
      return 'This block was changed or removed by another collaborator.'
    case 'block-identity-changed':
      return 'This block changed while your command was pending.'
    case 'block-source-missing':
      return 'The source marker for this block is no longer valid.'
    case 'target-missing':
      return 'The move target was changed or removed by another collaborator.'
    case 'target-identity-changed':
      return 'The move target changed while your command was pending.'
    case 'invalid-move-destination':
      return 'This move is no longer valid because the document structure changed.'
    case 'target-insert-invalid':
      return 'The target insertion point is no longer valid.'
    case 'move-in-flight':
      return 'A previous move is still syncing.'
    case 'root-delete-forbidden':
      return 'The root composer document cannot be deleted.'
    case 'version-conflict':
      return 'The source changed while the move was pending.'
    default:
      return fallback
  }
}

interface UseComposerCommandsOptions {
  document: ComposerDocument | null
  buildDocumentFromExtractions: (
    extractions: DocExtraction[]
  ) => ComposerDocument
  applyMutation: ApplyComposerSourceMutation
  applyMoveIntent: ApplyComposerMoveIntent
  updateBlock: (id: string, patch: Partial<ComposerBlock>) => void
  clearBlockPatch: (
    id: string,
    keys?: Array<keyof ComposerBlock | 'summary'>
  ) => void
  saveParagraphSummary: (
    blockId: string,
    summary: string,
    options?: { origin?: ComposerHistoryOrigin }
  ) => Promise<void>
  deleteSummaryInDoc: (
    docId: string,
    paragraphId: string,
    options?: { origin?: ComposerHistoryOrigin }
  ) => Promise<void>
  createSummary: CreateSummary
  migrateSummariesToDoc: MigrateSummariesToDoc
  refetchSummaries: () => Promise<void>
}

export function useComposerCommands({
  document,
  buildDocumentFromExtractions,
  applyMutation,
  applyMoveIntent,
  updateBlock,
  clearBlockPatch,
  saveParagraphSummary,
  deleteSummaryInDoc,
  createSummary,
  migrateSummariesToDoc,
  refetchSummaries,
}: UseComposerCommandsOptions) {
  const { t } = useTranslation()
  const { projectId } = useProjectContext()
  const {
    updateSection: updateExtractedSection,
    updateParagraph: updateExtractedParagraph,
    removeParagraph: removeExtractedParagraph,
    removeSection: removeExtractedSection,
    refetch: refetchProjectStructure,
    setLiveMergeSuppressed,
    invalidateLiveExtraction,
    normalizeCurrentDocumentMarkers,
  } = useProjectStructureContext()
  const [commandError, setCommandError] = useState<string | null>(null)
  const [commandErrorVersion, setCommandErrorVersion] = useState(0)
  const [isMoveSyncing, setIsMoveSyncing] = useState(false)
  const documentRef = useRef(document)
  const moveInFlightRef = useRef(false)

  useEffect(() => {
    documentRef.current = document
  }, [document])

  const showCommandError = useCallback((message: string) => {
    setCommandError(message)
    setCommandErrorVersion(version => version + 1)
  }, [])

  const failCommand = useCallback(
    (message: string): ComposerCommandResult => {
      showCommandError(message)
      return { ok: false, error: message }
    },
    [showCommandError]
  )

  const showMoveBlockedError = useCallback(() => {
    showCommandError(
      getCommandErrorMessage('move-in-flight', t('something_went_wrong'))
    )
  }, [showCommandError, t])

  const refreshComposerDocumentFromStructure = useCallback(async () => {
    const refreshedExtractions = await refetchProjectStructure()
    if (!refreshedExtractions) {
      return null
    }

    const refreshedDocument = buildDocumentFromExtractions(refreshedExtractions)
    documentRef.current = refreshedDocument
    return refreshedDocument
  }, [buildDocumentFromExtractions, refetchProjectStructure])

  const dispatchComposerCommand = useCallback(
    async (command: ComposerCommand): Promise<ComposerCommandResult> => {
      try {
        setCommandError(null)
        const latestDocument = documentRef.current

        if (!latestDocument) {
          return failCommand('Composer document is still loading.')
        }

        if (command.type === 'move-block') {
          if (moveInFlightRef.current) {
            return failCommand(
              getCommandErrorMessage('move-in-flight', t('something_went_wrong'))
            )
          }

          const draggedBlock = latestDocument.blocks[command.draggedBlockId]
          const targetBlock = latestDocument.blocks[command.targetBlockId]

          if (
            !draggedBlock ||
            !targetBlock ||
            command.draggedBlockId === command.targetBlockId
          ) {
            return failCommand(
              !draggedBlock || !targetBlock
                ? 'The move source or target was changed by another collaborator.'
                : 'This move is no longer valid.'
            )
          }

          if (draggedBlock.parentId !== command.expectedDraggedParentId) {
            throw new Error(
              'The dragged block moved while your command was pending.'
            )
          }

          if (targetBlock.parentId !== command.expectedTargetParentId) {
            throw new Error(
              'The move target moved while your command was pending.'
            )
          }

          moveInFlightRef.current = true
          setIsMoveSyncing(true)
          setLiveMergeSuppressed(true)

          try {
            try {
              const { plan: movePlan } = await applyMoveIntent(
                command,
                latestDocument,
                { origin: command.origin }
              )
              const isCrossDocumentMove =
                movePlan.source.docId !== movePlan.target.docId
              const movedParagraphIds =
                movePlan.kind === 'include-file'
                  ? []
                  : collectSubtreeParagraphIds(
                      latestDocument,
                      movePlan.draggedBlockId
                    )

              if (isCrossDocumentMove && movedParagraphIds.length > 0) {
                try {
                  await migrateSummariesToDoc(
                    movePlan.source.docId,
                    movePlan.target.docId,
                    movedParagraphIds,
                    { origin: command.origin }
                  )
                } catch {
                  // Ignore summary migration failures so the source move can finish.
                }
              }

              let refreshedDocument: ComposerDocument | null = null
              try {
                refreshedDocument = await refreshComposerDocumentFromStructure()
                invalidateLiveExtraction()
              } catch (error) {
                console.error(
                  '[ComposerCommands] Failed to refetch structure after move:',
                  error
                )
              }

              if (isCrossDocumentMove) {
                try {
                  await refetchSummaries()
                } catch {
                  // Ignore summary refetch failures so the source move can finish.
                }
              }
            } catch (error) {
              throw error
            }

            return {
              ok: true,
              document: refreshedDocument ?? undefined,
            }
          } finally {
            setLiveMergeSuppressed(false)
            moveInFlightRef.current = false
            setIsMoveSyncing(false)
          }
        }

        if (command.type === 'insert-block') {
          const targetBlock = latestDocument.blocks[command.targetBlockId]
          if (!targetBlock) {
            return failCommand(
              'The insert target was changed or removed by another collaborator.'
            )
          }

          const mutationResult = await applyMutation(
            targetBlock,
            {
              type: 'insert-block',
              position: command.position,
              blockType: command.blockType,
              sourceId: command.sourceId,
              content: command.content,
              figure: command.figure,
              table: command.table,
            },
            { origin: command.origin }
          )

          if (
            command.blockType === COMPOSER_BLOCK_TYPE.PARAGRAPH &&
            mutationResult.insertedRange
          ) {
            if (!mutationResult.insertedSourceId) {
              throw new Error('Inserted paragraph source id is missing.')
            }
            await createSummary({
              docId: mutationResult.insertedRange.docId,
              paragraphId: mutationResult.insertedSourceId,
              summary: command.content,
              origin: command.origin,
            })
            await refetchSummaries()
          }

          invalidateLiveExtraction()
          await normalizeCurrentDocumentMarkers()

          let refreshedDocument: ComposerDocument | null = null
          try {
            refreshedDocument = await refreshComposerDocumentFromStructure()
          } catch (error) {
            console.error(
              '[ComposerCommands] Failed to refetch structure after insert:',
              error
            )
          }

          return {
            ok: true,
            insertedBlockId: mutationResult.insertedSourceId,
            document: refreshedDocument ?? undefined,
          }
        }

        const block = latestDocument.blocks[command.blockId]
        if (!block) {
          return failCommand(
            'This block was changed or removed by another collaborator.'
          )
        }

        if (command.type === 'rename-section') {
          await applyMutation(
            block,
            {
              type: 'rename-section',
              nextTitle: command.nextTitle,
            },
            { origin: command.origin }
          )
          const currentBlock = documentRef.current?.blocks[command.blockId] ?? block
          const sourceLink = currentBlock.sourceLinks[0]
          if (
            sourceLink?.docId &&
            sourceLink.from !== undefined &&
            sourceLink.to !== undefined
          ) {
            updateExtractedSection({
              docId: sourceLink.docId,
              from: sourceLink.from,
              to: sourceLink.to,
              title: command.nextTitle,
            })
          }
          clearBlockPatch(command.blockId, ['title'])
          return { ok: true }
        }

        if (command.type === 'update-caption') {
          await applyMutation(
            block,
            {
              type: 'update-caption',
              nextCaption: command.nextCaption,
            },
            { origin: command.origin }
          )
          const currentBlock = documentRef.current?.blocks[command.blockId] ?? block
          const sourceLink = currentBlock.sourceLinks[0]
          const paragraphId = getComposerSourceIdentity(currentBlock)?.id ?? null
          if (sourceLink?.docId && paragraphId) {
            updateExtractedParagraph({
              docId: sourceLink.docId,
              paragraphId,
              patch: {
                caption: command.nextCaption,
                sectionTitle: command.nextCaption,
              },
            })
          }
          clearBlockPatch(command.blockId, ['caption'])
          return { ok: true }
        }

        if (command.type === 'update-summary') {
          await saveParagraphSummary(command.blockId, command.nextSummary, {
            origin: command.origin,
          })
          return { ok: true }
        }

        if (command.type === 'delete-summary') {
          const paragraphId = getComposerSourceIdentity(block)?.id ?? null
          const docId = block.sourceLinks[0]?.docId ?? block.docId ?? null
          if (!paragraphId || !docId) {
            throw new Error('This paragraph has no summary identity to delete.')
          }

          updateBlock(command.blockId, {
            summary: {
              ...block.summary,
              text: '',
              hasRecord: false,
              status: undefined,
              summaryVersion: undefined,
              errorTarget: undefined,
              generationTarget: undefined,
              generationId: undefined,
              streamingText: undefined,
              activityText: undefined,
            },
            syncStatus: 'empty',
          } as Partial<ComposerBlock>)

          try {
            await deleteSummaryInDoc(docId, paragraphId, {
              origin: command.origin,
            })
          } catch (error) {
            clearBlockPatch(command.blockId)
            throw error
          }
          return { ok: true }
        }

        if (command.type === 'patch-block') {
          updateBlock(command.blockId, command.patch)
          return { ok: true }
        }

        if (command.type === 'delete-file') {
          if (
            !isComposerFileBlock(block) ||
            block.identity.kind !== 'file' ||
            !block.docId
          ) {
            throw new Error('Only top-level Composer file blocks can delete files.')
          }

          await syncDelete(projectId, 'doc', block.docId, {
            origin: command.origin,
          })
          invalidateLiveExtraction()
          let refreshedDocument: ComposerDocument | null = null
          try {
            refreshedDocument = await refreshComposerDocumentFromStructure()
          } catch (error) {
            console.error(
              '[ComposerCommands] Failed to refetch structure after file delete:',
              error
            )
          }
          return { ok: true, document: refreshedDocument ?? undefined }
        }

        const deleteIncludedFile =
          command.type === 'delete-block' && command.deleteIncludedFile === true
        const mutationResult = await applyMutation(
          block,
          {
            type:
              command.type === 'delete-section-header'
                ? 'delete-section-header'
                : 'delete-block',
          },
          { origin: command.origin }
        )
        invalidateLiveExtraction()
        const currentBlock = documentRef.current?.blocks[command.blockId] ?? block
        const sourceLink = currentBlock.sourceLinks[0]
        if (
          isComposerSectionBlock(currentBlock) &&
          mutationResult.deletedRange
        ) {
          removeExtractedSection({
            docId: mutationResult.deletedRange.docId,
            from: mutationResult.deletedRange.from,
            to: mutationResult.deletedRange.to,
          })
        } else if (!isComposerFileBlock(currentBlock)) {
          const paragraphId = getComposerSourceIdentity(currentBlock)?.id ?? null
          if (sourceLink?.docId && paragraphId) {
            removeExtractedParagraph(sourceLink.docId, paragraphId)
          }
        }

        if (deleteIncludedFile) {
          if (
            !isComposerFileBlock(currentBlock) ||
            currentBlock.identity.kind !== 'include' ||
            !currentBlock.docId
          ) {
            throw new Error('Only include file blocks can delete included files.')
          }

          await syncDelete(projectId, 'doc', currentBlock.docId, {
            origin: command.origin,
          })
        }

        let refreshedDocument: ComposerDocument | null = null
        try {
          refreshedDocument = await refreshComposerDocumentFromStructure()
        } catch (error) {
          console.error(
            '[ComposerCommands] Failed to refetch structure after delete:',
            error
          )
        }

        return { ok: true, document: refreshedDocument ?? undefined }
      } catch (error) {
        if (
          error &&
          typeof error === 'object' &&
          'name' in error &&
          error.name === 'ComposerMutationError'
        ) {
          console.warn('[ComposerCommands] Composer mutation failed', {
            command,
            code: (error as ComposerMutationError).code,
            message: error instanceof Error ? error.message : String(error),
          })
          const message = getCommandErrorMessage(
            (error as ComposerMutationError).code,
            t('something_went_wrong')
          )
          showCommandError(message)
          return { ok: false, error: message }
        } else {
          const message =
            error instanceof Error ? error.message : t('something_went_wrong')
          showCommandError(message)
          return { ok: false, error: message }
        }
      }
    },
    [
      applyMutation,
      applyMoveIntent,
      clearBlockPatch,
      createSummary,
      deleteSummaryInDoc,
      migrateSummariesToDoc,
      projectId,
      refetchSummaries,
      refreshComposerDocumentFromStructure,
      removeExtractedParagraph,
      removeExtractedSection,
      saveParagraphSummary,
      setLiveMergeSuppressed,
      showCommandError,
      t,
      updateBlock,
      updateExtractedParagraph,
      updateExtractedSection,
      invalidateLiveExtraction,
      normalizeCurrentDocumentMarkers,
      failCommand,
    ]
  )

  return {
    commandError,
    commandErrorVersion,
    isMoveSyncing,
    showMoveBlockedError,
    dispatchComposerCommand,
  }
}
