import { useCallback, type MutableRefObject } from 'react'
import type { ComposerBlock, ComposerDocument } from '../types/composer'
import type { ComposerMoveIntent, ComposerMovePlan } from '../types/composer-move'
import {
  canMoveBlock,
  type ComposerBlockMoveSlot,
  resolveMoveDestination,
} from '../utils/composer-block-move'
import { createComposerMovePlan } from '../utils/composer-move-plan'
import {
  dispatchDocumentTextReplacement,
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
import type {
  ComposerSourceDocumentAccess,
  ResolvedBlockSourceContext,
} from './use-composer-source-documents'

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

function getPreferredSourceOffset(block: ComposerBlock, docId: string) {
  const fallbackRange = getStoredSourceRange(block)
  return fallbackRange?.docId === docId ? fallbackRange.from : block.from
}

interface LatestMovePlanContext {
  latestDocument: ComposerDocument
  latestDraggedBlock: ComposerBlock
  latestTargetBlock: ComposerBlock
}

function resolveLatestMovePlanContext(
  document: ComposerDocument,
  plan: ComposerMovePlan
): LatestMovePlanContext {
  const latestDraggedBlock = document.blocks[plan.draggedBlockId]
  const latestTargetBlock = document.blocks[plan.targetBlockId]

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
    document,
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

  return {
    latestDocument: document,
    latestDraggedBlock,
    latestTargetBlock,
  }
}

function assertMoveSourceRangeStillMatches(params: {
  phase: string
  plan: ComposerMovePlan
  context: LatestMovePlanContext
  docId: string
  docText: string
}) {
  const { phase, plan, context, docId, docText } = params
  const latestSourceRange = getMovableBlockRange(
    docText,
    context.latestDraggedBlock
  )

  if (isSameRange(latestSourceRange, plan.source.range)) {
    return
  }

  logMoveSourceRangeMismatch({
    phase,
    plan,
    block: context.latestDraggedBlock,
    currentDocument: context.latestDocument,
    docId,
    docLength: docText.length,
    latestRange: latestSourceRange,
  })
  throw createMutationError(
    'block-source-missing',
    'The dragged block source range changed while the move was pending.'
  )
}

function assertTargetInsertAtStillMatches(
  plan: ComposerMovePlan,
  context: LatestMovePlanContext,
  docText: string
) {
  const latestInsertAt = resolveTargetInsertAt(
    context.latestDocument,
    docText,
    context.latestDraggedBlock,
    context.latestTargetBlock,
    plan.slot
  )

  if (latestInsertAt === plan.target.insertAt) {
    return
  }

  throw createMutationError(
    'target-insert-invalid',
    'The target insertion point changed while the move was pending.'
  )
}

export function useComposerSourceMoves(params: {
  composerDocumentRef: MutableRefObject<ComposerDocument | null>
  ensureDocReady: (
    docId: string,
    offset?: number
  ) => Promise<ResolvedBlockSourceContext['view']>
  ensureSourceDocumentAccess: (
    docId: string,
    offset?: number
  ) => Promise<ComposerSourceDocumentAccess>
  waitForDocsSaved: (docIds: string[]) => Promise<void>
}) {
  const {
    composerDocumentRef,
    ensureDocReady,
    ensureSourceDocumentAccess,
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

      const targetOffset = getPreferredSourceOffset(targetBlock, targetDocId)
      const targetAccess = await ensureSourceDocumentAccess(
        targetDocId,
        targetOffset
      )
      const targetDocText = targetAccess.text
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
        insertAt,
      }
    },
    [ensureSourceDocumentAccess]
  )

  const prepareMovePlan = useCallback(
    async (intent: ComposerMoveIntent): Promise<ComposerMovePlan> => {
      const latestDocument = composerDocumentRef.current
      if (!latestDocument) {
        throw createMutationError(
          'document-not-ready',
          'Composer document is not ready.'
        )
      }

      const latestDraggedBlock = latestDocument.blocks[intent.draggedBlockId]
      const latestTargetBlock = latestDocument.blocks[intent.targetBlockId]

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

      if (latestDraggedBlock.parentId !== intent.expectedDraggedParentId) {
        throw createMutationError(
          'invalid-move-destination',
          'The dragged block moved while the command was pending.'
        )
      }

      if (latestTargetBlock.parentId !== intent.expectedTargetParentId) {
        throw createMutationError(
          'invalid-move-destination',
          'The move target moved while the command was pending.'
        )
      }

      if (
        !canMoveBlock(
          latestDocument,
          latestDraggedBlock,
          latestTargetBlock,
          intent.slot
        )
      ) {
        throw createMutationError(
          'invalid-move-destination',
          'This block cannot be moved to the requested target.'
        )
      }

      const sourceIdentity = getBlockSourceIdentity(latestDraggedBlock)

      if (!sourceIdentity) {
        throw createMutationError(
          'block-source-missing',
          'This block has no source document to update.'
        )
      }

      const sourceAccess = await ensureSourceDocumentAccess(
        sourceIdentity.docId,
        getPreferredSourceOffset(latestDraggedBlock, sourceIdentity.docId)
      )
      const docText = sourceAccess.text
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
          slot: intent.slot,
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
        intent.slot
      )

      const movePlan = createComposerMovePlan({
        document: latestDocument,
        draggedBlock: latestDraggedBlock,
        targetBlock: latestTargetBlock,
        slot: intent.slot,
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
      ensureSourceDocumentAccess,
      resolveLatestTargetInsertAt,
    ]
  )

  const applySameDocumentMovePlan = useCallback(
    async (
      plan: ComposerMovePlan,
      context: LatestMovePlanContext,
      originalDocs: Map<string, string>,
      changedDocIds: Set<string>
    ) => {
      const sourceView = await ensureDocReady(
        plan.source.docId,
        plan.source.range.from
      )
      const sourceDocText = sourceView.state.doc.toString()
      originalDocs.set(plan.source.docId, sourceDocText)

      assertMoveSourceRangeStillMatches({
        phase: 'apply:same-doc',
        plan,
        context,
        docId: plan.source.docId,
        docText: sourceDocText,
      })
      assertTargetInsertAtStillMatches(plan, context, sourceDocText)

      const finalDocText = moveSourceRangeInDocument(
        sourceDocText,
        {
          from: plan.source.range.from,
          to: plan.source.range.to,
        },
        plan.target.insertAt
      )

      if (finalDocText === sourceDocText) {
        return
      }

      dispatchDocumentTextReplacement(sourceView, finalDocText)
      changedDocIds.add(plan.source.docId)
      await waitForDocsSaved([plan.source.docId])
    },
    [ensureDocReady, waitForDocsSaved]
  )

  const applyCrossDocumentMovePlan = useCallback(
    async (
      plan: ComposerMovePlan,
      context: LatestMovePlanContext,
      originalDocs: Map<string, string>,
      changedDocIds: Set<string>
    ) => {
      let needsStructureRefetch = false
      const sourceAccess = await ensureSourceDocumentAccess(
        plan.source.docId,
        plan.source.range.from
      )
      const sourceDocText = sourceAccess.text
      originalDocs.set(plan.source.docId, sourceDocText)

      assertMoveSourceRangeStillMatches({
        phase: 'apply:cross-doc-source',
        plan,
        context,
        docId: plan.source.docId,
        docText: sourceDocText,
      })

      const targetAccess = await ensureSourceDocumentAccess(
        plan.target.docId,
        plan.target.insertAt
      )
      const targetDocText = targetAccess.text
      originalDocs.set(plan.target.docId, targetDocText)

      assertTargetInsertAtStillMatches(plan, context, targetDocText)

      const removal = removeSourceRange(sourceDocText, {
        from: plan.source.range.from,
        to: plan.source.range.to,
      })

      if (removal.nextDocText !== sourceDocText) {
        sourceAccess.applyFullText(removal.nextDocText)
        changedDocIds.add(plan.source.docId)
        needsStructureRefetch ||= !sourceAccess.isVisible
      }

      if (changedDocIds.has(plan.source.docId)) {
        await waitForDocsSaved([plan.source.docId])
      }

      const finalTargetDocText = insertSourceRange(
        targetDocText,
        plan.target.insertAt,
        removal.movedSource
      )

      if (finalTargetDocText !== targetDocText) {
        targetAccess.applyFullText(finalTargetDocText)
        changedDocIds.add(plan.target.docId)
        needsStructureRefetch ||= !targetAccess.isVisible
      }

      await waitForDocsSaved([plan.target.docId])
      return {
        needsStructureRefetch,
      }
    },
    [ensureSourceDocumentAccess, waitForDocsSaved]
  )

  const restoreChangedSourceDocuments = useCallback(
    async (originalDocs: Map<string, string>, changedDocIds: Set<string>) => {
      const restoredDocIds: string[] = []

      for (const docId of changedDocIds) {
        const originalText = originalDocs.get(docId)
        if (originalText === undefined) {
          continue
        }

        const restoreAccess = await ensureSourceDocumentAccess(docId)
        restoreAccess.applyFullText(originalText)
        restoredDocIds.push(docId)
      }

      await waitForDocsSaved(restoredDocIds)

      for (const docId of restoredDocIds) {
        const originalText = originalDocs.get(docId)
        if (originalText === undefined) {
          continue
        }

        const restoredAccess = await ensureSourceDocumentAccess(docId)
        if (restoredAccess.text !== originalText) {
          throw new Error(`Failed to verify restored source document ${docId}.`)
        }
      }

      return restoredDocIds
    },
    [ensureSourceDocumentAccess, waitForDocsSaved]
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

      const context = resolveLatestMovePlanContext(latestDocument, plan)

      const originalDocs = new Map<string, string>()
      const changedDocIds = new Set<string>()

      try {
        if (plan.source.docId === plan.target.docId) {
          await applySameDocumentMovePlan(
            plan,
            context,
            originalDocs,
            changedDocIds
          )
          return { needsStructureRefetch: false }
        }

        const result = await applyCrossDocumentMovePlan(
          plan,
          context,
          originalDocs,
          changedDocIds
        )
        return result
      } catch (error) {
        if (changedDocIds.size > 0) {
          try {
            const restoredDocIds = await restoreChangedSourceDocuments(
              originalDocs,
              changedDocIds
            )
            console.warn('[ComposerSourceSync] Restored failed move source edits', {
              moveId: plan.moveId,
              restoredDocIds,
            })
          } catch (restoreError) {
            console.error('[ComposerSourceSync] Failed to restore move source:', {
              moveId: plan.moveId,
              changedDocIds: Array.from(changedDocIds),
              restoreError,
            })
          }
        }

        throw error
      }
    },
    [
      applyCrossDocumentMovePlan,
      applySameDocumentMovePlan,
      composerDocumentRef,
      restoreChangedSourceDocuments,
    ]
  )

  return {
    prepareMovePlan,
    applyMovePlan,
  }
}
