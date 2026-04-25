import { useCallback, type MutableRefObject } from 'react'
import type { ComposerBlock, ComposerDocument } from '../types/composer'
import type { ComposerMovePlan } from '../types/composer-move'
import {
  canMoveBlock,
  type ComposerBlockMoveSlot,
  resolveMoveDestination,
} from '../utils/composer-block-move'
import { createComposerMovePlan } from '../utils/composer-move-plan'
import {
  dispatchFullDocumentChange,
  insertSourceRange,
  moveSourceRangeInDocument,
  removeSourceRange,
} from '../utils/composer-source-edits'
import {
  getBlockSourceIdentity,
  getMovableBlockRange,
  getStoredSourceRange,
  resolveMoveTargetContext,
  resolveTargetInsertAt,
  type ComposerSourceRange,
} from '../utils/composer-source-ranges'
import { createMutationError } from './composer-source-sync-errors'
import type { ComposerMutationResult } from './use-composer-source-mutations'
import type { ResolvedBlockSourceContext } from './use-composer-source-documents'

function hasSameBlockIdentity(current: ComposerBlock, expected: ComposerBlock) {
  return (
    current.type === expected.type &&
    current.identity.kind === expected.identity.kind &&
    current.identity.id === expected.identity.id
  )
}

function hasPlanBlockIdentity(
  block: ComposerBlock,
  identity: ComposerMovePlan['source']['blockIdentity']
) {
  return (
    block.type === identity.type &&
    block.identity.kind === identity.kind &&
    block.identity.id === identity.id
  )
}

function isSameRange(
  current: ComposerSourceRange | null,
  expected: ComposerSourceRange
) {
  return (
    current?.docId === expected.docId &&
    current.from === expected.from &&
    current.to === expected.to
  )
}

function logMoveSourceRangeMismatch(params: {
  phase: string
  plan: ComposerMovePlan
  block: ComposerBlock
  currentDocument: ComposerDocument
  docId: string
  docLength: number
  latestRange: ComposerSourceRange | null
}) {
  const { phase, plan, block, currentDocument, docId, docLength, latestRange } =
    params

  console.warn('[ComposerSourceSync] Move source marker mismatch', {
    phase,
    moveId: plan.moveId,
    draggedBlockId: plan.draggedBlockId,
    draggedBlockType: block.type,
    draggedBlockIdentity: block.identity,
    draggedBlockDocId: block.docId,
    draggedBlockParentId: block.parentId,
    draggedBlockSourceLinks: block.sourceLinks,
    targetBlockId: plan.targetBlockId,
    slot: plan.slot,
    planSourceDocId: plan.source.docId,
    planSourceRange: plan.source.range,
    latestDocId: docId,
    latestDocLength: docLength,
    latestRange,
    documentVersion: currentDocument.version,
  })
}

function describeSourceDocument(
  document: ComposerDocument,
  docId: string | null | undefined
) {
  if (!docId) {
    return null
  }

  const sourceDocument = document.sourceDocuments[docId]
  return {
    docId,
    name: sourceDocument?.name ?? null,
    path: sourceDocument?.path ?? null,
  }
}

function describeMoveBlock(block: ComposerBlock | null | undefined) {
  if (!block) {
    return null
  }

  return {
    id: block.id,
    type: block.type,
    identity: block.identity,
    parentId: block.parentId,
    docId: block.docId ?? null,
    hostDocId: block.type === 'file' ? block.hostDocId ?? null : undefined,
    path: block.type === 'file' ? block.path ?? null : undefined,
    sourceLinks: block.sourceLinks,
  }
}

export function useComposerSourceMoves(params: {
  composerDocumentRef: MutableRefObject<ComposerDocument | null>
  ensureDocReady: (
    docId: string,
    offset?: number
  ) => Promise<ResolvedBlockSourceContext['view']>
  resolveLatestBlockSourceContext: (
    block: ComposerBlock
  ) => Promise<ResolvedBlockSourceContext>
  waitForDocsSaved: (docIds: string[]) => Promise<void>
}) {
  const {
    composerDocumentRef,
    ensureDocReady,
    resolveLatestBlockSourceContext,
    waitForDocsSaved,
  } = params

  const resolveLatestTargetInsertAt = useCallback(
    async (
      latestDocument: ComposerDocument,
      draggedBlock: ComposerBlock,
      targetBlock: ComposerBlock,
      slot: ComposerBlockMoveSlot
    ) => {
      const moveTargetContext = resolveMoveTargetContext(
        latestDocument,
        draggedBlock,
        targetBlock,
        slot
      )
      if (!moveTargetContext) {
        throw createMutationError(
          'invalid-move-destination',
          'Unable to determine the target source document.'
        )
      }
      const { targetDocId } = moveTargetContext

      const fallbackRange = getStoredSourceRange(targetBlock)
      const targetOffset =
        fallbackRange?.docId === targetDocId
          ? fallbackRange.from
          : targetBlock.from
      console.info('[ComposerSourceSync] resolve move target document', {
        targetBlock: describeMoveBlock(targetBlock),
        draggedBlock: describeMoveBlock(draggedBlock),
        slot,
        targetDoc: describeSourceDocument(latestDocument, targetDocId),
        targetOffset,
        destination: moveTargetContext.destination,
        destinationParent: describeMoveBlock(
          moveTargetContext.destinationParent
        ),
      })
      const targetView = await ensureDocReady(targetDocId, targetOffset)
      const targetDocText = targetView.state.doc.toString()
      const insertAt = resolveTargetInsertAt(
        latestDocument,
        targetDocText,
        draggedBlock,
        targetBlock,
        slot
      )

      if (insertAt === null) {
        throw createMutationError(
          'target-insert-invalid',
          'Unable to determine the target insertion point.'
        )
      }

      return {
        targetDocId,
        targetView,
        targetDocText,
        insertAt,
      }
    },
    [ensureDocReady]
  )

  const prepareMovePlan = useCallback(
    async (
      draggedBlock: ComposerBlock,
      targetBlock: ComposerBlock,
      slot: ComposerBlockMoveSlot
    ): Promise<ComposerMovePlan> => {
      const latestDocument = composerDocumentRef.current
      if (!latestDocument) {
        throw createMutationError(
          'document-not-ready',
          'Composer document is not ready.'
        )
      }

      const latestDraggedBlock = latestDocument.blocks[draggedBlock.id]
      const latestTargetBlock = latestDocument.blocks[targetBlock.id]

      if (!latestDraggedBlock) {
        throw createMutationError(
          'block-missing',
          'This block no longer exists in the composer document.'
        )
      }

      if (!latestTargetBlock) {
        throw createMutationError(
          'target-missing',
          'The target block no longer exists in the composer document.'
        )
      }

      if (!hasSameBlockIdentity(latestDraggedBlock, draggedBlock)) {
        throw createMutationError(
          'block-identity-changed',
          'This block changed while the command was pending.'
        )
      }

      if (!hasSameBlockIdentity(latestTargetBlock, targetBlock)) {
        throw createMutationError(
          'target-identity-changed',
          'The target block changed while the command was pending.'
        )
      }

      if (
        !canMoveBlock(latestDocument, latestDraggedBlock, latestTargetBlock, slot)
      ) {
        throw createMutationError(
          'invalid-move-destination',
          'This block cannot be moved to the requested target.'
        )
      }

      const sourceIdentity = getBlockSourceIdentity(latestDraggedBlock)
      console.info('[ComposerSourceSync] resolve move source document', {
        draggedBlock: describeMoveBlock(latestDraggedBlock),
        targetBlock: describeMoveBlock(latestTargetBlock),
        slot,
        sourceIdentity,
        sourceDoc: describeSourceDocument(latestDocument, sourceIdentity?.docId),
        documentVersion: latestDocument.version,
      })

      const { docText } = await resolveLatestBlockSourceContext(latestDraggedBlock)
      const dragRange = getMovableBlockRange(docText, latestDraggedBlock)

      if (!dragRange) {
        console.warn('[ComposerSourceSync] Unable to prepare move source range', {
          draggedBlockId: latestDraggedBlock.id,
          draggedBlockType: latestDraggedBlock.type,
          draggedBlockIdentity: latestDraggedBlock.identity,
          draggedBlockDocId: latestDraggedBlock.docId,
          draggedBlockParentId: latestDraggedBlock.parentId,
          draggedBlockSourceLinks: latestDraggedBlock.sourceLinks,
          targetBlockId: latestTargetBlock.id,
          targetBlockType: latestTargetBlock.type,
          slot,
          documentVersion: latestDocument.version,
          docTextLength: docText.length,
        })
        throw createMutationError(
          'block-source-missing',
          'Unable to determine the dragged block range in source.'
        )
      }

      const { targetDocId, insertAt } = await resolveLatestTargetInsertAt(
        latestDocument,
        latestDraggedBlock,
        latestTargetBlock,
        slot
      )

      console.info('[ComposerSourceSync] prepare move plan documents', {
        draggedBlock: describeMoveBlock(latestDraggedBlock),
        targetBlock: describeMoveBlock(latestTargetBlock),
        slot,
        sourceDoc: describeSourceDocument(latestDocument, dragRange.docId),
        sourceRange: dragRange,
        targetDoc: describeSourceDocument(latestDocument, targetDocId),
        targetInsertAt: insertAt,
        documentVersion: latestDocument.version,
      })

      const movePlan = createComposerMovePlan({
        document: latestDocument,
        draggedBlock: latestDraggedBlock,
        targetBlock: latestTargetBlock,
        slot,
        sourceRange: dragRange,
        targetDocId,
        insertAt,
      })

      if (!movePlan) {
        throw createMutationError(
          'invalid-move-destination',
          'This move is no longer valid because the document structure changed.'
        )
      }

      return movePlan
    },
    [
      composerDocumentRef,
      resolveLatestBlockSourceContext,
      resolveLatestTargetInsertAt,
    ]
  )

  const applyMovePlan = useCallback(
    async (plan: ComposerMovePlan): Promise<ComposerMutationResult> => {
      const latestDocument = composerDocumentRef.current
      if (!latestDocument) {
        throw createMutationError(
          'document-not-ready',
          'Composer document is not ready.'
        )
      }

      const latestDraggedBlock = latestDocument.blocks[plan.draggedBlockId]
      const latestTargetBlock = latestDocument.blocks[plan.targetBlockId]

      if (!latestDraggedBlock) {
        throw createMutationError(
          'block-missing',
          'This block no longer exists in the composer document.'
        )
      }

      if (!latestTargetBlock) {
        throw createMutationError(
          'target-missing',
          'The target block no longer exists in the composer document.'
        )
      }

      if (!hasPlanBlockIdentity(latestDraggedBlock, plan.source.blockIdentity)) {
        throw createMutationError(
          'block-identity-changed',
          'This block changed while the command was pending.'
        )
      }

      if (!hasPlanBlockIdentity(latestTargetBlock, plan.target.blockIdentity)) {
        throw createMutationError(
          'target-identity-changed',
          'The target block changed while the command was pending.'
        )
      }

      const latestDestination = resolveMoveDestination(
        latestDocument,
        latestDraggedBlock,
        latestTargetBlock,
        plan.slot
      )

      if (
        !latestDestination ||
        latestDestination.parentId !== plan.target.parentId ||
        latestDestination.insertIndex !== plan.target.insertIndex ||
        latestDestination.previousSiblingId !== plan.target.previousSiblingId ||
        latestDestination.nextSiblingId !== plan.target.nextSiblingId
      ) {
        throw createMutationError(
          'invalid-move-destination',
          'This move is no longer valid because the document structure changed.'
        )
      }

      const originalDocs = new Map<string, string>()
      const changedDocIds = new Set<string>()

      try {
        if (plan.source.docId === plan.target.docId) {
          const sourceView = await ensureDocReady(
            plan.source.docId,
            plan.source.range.from
          )
          const sourceDocText = sourceView.state.doc.toString()
          originalDocs.set(plan.source.docId, sourceDocText)

          const latestSourceRange = getMovableBlockRange(
            sourceDocText,
            latestDraggedBlock
          )

          if (!isSameRange(latestSourceRange, plan.source.range)) {
            logMoveSourceRangeMismatch({
              phase: 'apply:same-doc',
              plan,
              block: latestDraggedBlock,
              currentDocument: latestDocument,
              docId: plan.source.docId,
              docLength: sourceDocText.length,
              latestRange: latestSourceRange,
            })
            throw createMutationError(
              'block-source-missing',
              'The dragged block source range changed while the move was pending.'
            )
          }

          const latestInsertAt = resolveTargetInsertAt(
            latestDocument,
            sourceDocText,
            latestDraggedBlock,
            latestTargetBlock,
            plan.slot
          )

          if (latestInsertAt === null || latestInsertAt !== plan.target.insertAt) {
            throw createMutationError(
              'target-insert-invalid',
              'The target insertion point changed while the move was pending.'
            )
          }

          const finalDocText = moveSourceRangeInDocument(
            sourceDocText,
            {
              from: plan.source.range.from,
              to: plan.source.range.to,
            },
            plan.target.insertAt
          )

          if (finalDocText !== sourceDocText) {
            dispatchFullDocumentChange(sourceView, finalDocText)
            changedDocIds.add(plan.source.docId)
            await waitForDocsSaved([plan.source.docId])
          }

          return {}
        }

        const sourceView = await ensureDocReady(
          plan.source.docId,
          plan.source.range.from
        )
        const sourceDocText = sourceView.state.doc.toString()
        originalDocs.set(plan.source.docId, sourceDocText)

        const latestSourceRange = getMovableBlockRange(
          sourceDocText,
          latestDraggedBlock
        )

        if (!isSameRange(latestSourceRange, plan.source.range)) {
          logMoveSourceRangeMismatch({
            phase: 'apply:cross-doc-source',
            plan,
            block: latestDraggedBlock,
            currentDocument: latestDocument,
            docId: plan.source.docId,
            docLength: sourceDocText.length,
            latestRange: latestSourceRange,
          })
          throw createMutationError(
            'block-source-missing',
            'The dragged block source range changed while the move was pending.'
          )
        }

        const removal = removeSourceRange(sourceDocText, {
          from: plan.source.range.from,
          to: plan.source.range.to,
        })

        if (removal.nextDocText !== sourceDocText) {
          dispatchFullDocumentChange(sourceView, removal.nextDocText)
          changedDocIds.add(plan.source.docId)
        }

        if (changedDocIds.has(plan.source.docId)) {
          await waitForDocsSaved([plan.source.docId])
        }

        console.info('[ComposerSourceSync] apply cross-doc move target', {
          moveId: plan.moveId,
          sourceDoc: describeSourceDocument(latestDocument, plan.source.docId),
          sourceRange: plan.source.range,
          targetDoc: describeSourceDocument(latestDocument, plan.target.docId),
          targetInsertAt: plan.target.insertAt,
          draggedBlock: describeMoveBlock(latestDraggedBlock),
          targetBlock: describeMoveBlock(latestTargetBlock),
          changedSourceDoc: changedDocIds.has(plan.source.docId),
        })

        const targetView = await ensureDocReady(
          plan.target.docId,
          plan.target.insertAt
        )
        const targetDocText = targetView.state.doc.toString()
        originalDocs.set(plan.target.docId, targetDocText)

        const latestInsertAt = resolveTargetInsertAt(
          latestDocument,
          targetDocText,
          latestDraggedBlock,
          latestTargetBlock,
          plan.slot
        )

        if (latestInsertAt === null || latestInsertAt !== plan.target.insertAt) {
          throw createMutationError(
            'target-insert-invalid',
            'The target insertion point changed while the move was pending.'
          )
        }

        const finalTargetDocText = insertSourceRange(
          targetDocText,
          plan.target.insertAt,
          removal.movedSource
        )

        if (finalTargetDocText !== targetDocText) {
          dispatchFullDocumentChange(targetView, finalTargetDocText)
          changedDocIds.add(plan.target.docId)
        }

        await waitForDocsSaved([plan.target.docId])

        return {}
      } catch (error) {
        if (changedDocIds.size > 0) {
          try {
            for (const docId of changedDocIds) {
              const originalText = originalDocs.get(docId)
              if (originalText === undefined) {
                continue
              }
              const restoreView = await ensureDocReady(docId)
              dispatchFullDocumentChange(restoreView, originalText)
            }
            await waitForDocsSaved(Array.from(changedDocIds))
          } catch (restoreError) {
            console.error(
              '[ComposerSourceSync] Failed to restore move source:',
              restoreError
            )
          }
        }

        throw error
      }
    },
    [composerDocumentRef, ensureDocReady, waitForDocsSaved]
  )

  return {
    prepareMovePlan,
    applyMovePlan,
  }
}
