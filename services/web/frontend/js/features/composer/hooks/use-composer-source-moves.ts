import { useCallback, type MutableRefObject } from 'react'
import { FetchError, postJSON } from '@/infrastructure/fetch-json'
import { useProjectContext } from '@/shared/context/project-context'
import { clearProjectSourceDocumentCache } from '@/features/block-structure/utils/project-source-documents'
import {
  isComposerFileBlock,
  type ComposerBlock,
  type ComposerDocument,
} from '../types/composer'
import type { AnyOperation } from '../../../../../types/change'
import type { ComposerMoveIntent, ComposerMovePlan } from '../types/composer-move'
import {
  canMoveBlock,
  type ComposerBlockMoveSlot,
} from '../utils/composer-block-move'
import { createComposerMovePlan } from '../utils/composer-move-plan'
import {
  buildReplaceOp,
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
} from '../utils/composer-source-ranges'
import { createMutationError } from './composer-source-sync-errors'
import type { ComposerMutationResult } from './use-composer-source-mutations'
import type { ComposerSourceDocumentAccess } from './use-composer-source-documents'
import { waitForDocumentClean } from './use-composer-source-documents'
import type { ComposerHistoryOrigin } from '../types/history-origin'

interface ComposerSourceOpsResult {
  ok: true
  changedDocIds: string[]
  versions: Record<string, number>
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

function getPreferredSourceOffset(block: ComposerBlock, docId: string) {
  const fallbackRange = getStoredSourceRange(block)
  return fallbackRange?.docId === docId ? fallbackRange.from : block.from
}

function getIncludeBlockHostDocId(block: ComposerBlock) {
  return isComposerFileBlock(block)
    ? block.hostDocId ?? block.sourceLinks[0]?.docId ?? null
    : null
}

function getMoveValidationDebugBlock(block: ComposerBlock | undefined) {
  if (!block) {
    return null
  }

  return {
    id: block.id,
    type: block.type,
    identity: block.identity,
    parentId: block.parentId,
    childIds: block.childIds,
    order: block.order,
    docId: block.docId,
    hostDocId: isComposerFileBlock(block) ? block.hostDocId : undefined,
    from: block.from,
    to: block.to,
    sourceLinks: block.sourceLinks,
  }
}

async function getCleanSourceText(access: ComposerSourceDocumentAccess) {
  if (!access.document) {
    return access.text
  }

  await waitForDocumentClean(access.document)
  return access.document.getSnapshot() ?? access.text
}

async function getCleanSourceSnapshot(access: ComposerSourceDocumentAccess) {
  if (!access.document) {
    return {
      text: access.text,
      version: access.version,
    }
  }

  await waitForDocumentClean(access.document)
  const text = access.document.getSnapshot()
  const version = access.document.getVersion()
  if (text === undefined || version === undefined) {
    throw createMutationError(
      'document-not-ready',
      'The source document is not ready.'
    )
  }

  return {
    text,
    version,
  }
}

function validateLatestMovePlanBlocks(
  document: ComposerDocument,
  plan: ComposerMovePlan
) {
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
    console.warn('[ComposerSourceMoves] Move source identity validation failed', {
      plan: {
        moveId: plan.moveId,
        draggedBlockId: plan.draggedBlockId,
        targetBlockId: plan.targetBlockId,
        slot: plan.slot,
        snapshotVersion: plan.snapshotVersion,
        source: plan.source,
        target: plan.target,
      },
      latestDraggedBlock: getMoveValidationDebugBlock(latestDraggedBlock),
      latestTargetBlock: getMoveValidationDebugBlock(latestTargetBlock),
    })
    throw createMutationError(
      'block-identity-changed',
      'This block changed while the command was pending.'
    )
  }

  if (!hasPlanBlockIdentity(latestTargetBlock, plan.target.blockIdentity)) {
    console.warn('[ComposerSourceMoves] Move target identity validation failed', {
      plan: {
        moveId: plan.moveId,
        draggedBlockId: plan.draggedBlockId,
        targetBlockId: plan.targetBlockId,
        slot: plan.slot,
        snapshotVersion: plan.snapshotVersion,
        source: plan.source,
        target: plan.target,
      },
      latestDraggedBlock: getMoveValidationDebugBlock(latestDraggedBlock),
      latestTargetBlock: getMoveValidationDebugBlock(latestTargetBlock),
    })
    throw createMutationError(
      'target-identity-changed',
      'The target block changed while the command was pending.'
    )
  }

  if (plan.kind === 'include-file') {
    if (!plan.includeFile || !isComposerFileBlock(latestDraggedBlock)) {
      throw createMutationError(
        'block-source-missing',
        'This included file block has no source document to update.'
      )
    }

    if (
      latestDraggedBlock.docId !== plan.includeFile.includedDocId ||
      getIncludeBlockHostDocId(latestDraggedBlock) !==
        plan.includeFile.currentHostDocId
    ) {
      throw createMutationError(
        'block-identity-changed',
        'This included file block changed while the command was pending.'
      )
    }
  }
}

export function useComposerSourceMoves(params: {
  composerDocumentRef: MutableRefObject<ComposerDocument | null>
  ensureSourceDocumentAccess: (
    docId: string,
    offset?: number
  ) => Promise<ComposerSourceDocumentAccess>
  refreshVisibleSourceDocument: (
    docId: string,
    offset?: number
  ) => Promise<void>
  waitForDocsSaved: (docIds: string[]) => Promise<void>
}) {
  const {
    composerDocumentRef,
    ensureSourceDocumentAccess,
    refreshVisibleSourceDocument,
    waitForDocsSaved,
  } = params
  const { projectId } = useProjectContext()

  const postSourceOps = useCallback(
    async (
      moveId: string,
      ops: Array<{ docId: string; version: number; op: AnyOperation[] }>,
      origin?: ComposerHistoryOrigin
    ) => {
      try {
        const result = await postJSON<ComposerSourceOpsResult>(
          `/project/${projectId}/composer/source-ops`,
          {
            body: {
              moveId,
              ...(origin ? { origin } : {}),
              ops,
            },
          }
        )
        result.changedDocIds.forEach(docId =>
          clearProjectSourceDocumentCache(projectId, docId)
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
            'The source changed while the move was pending.'
          )
        }
        throw error
      }
    },
    [projectId]
  )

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
      const targetDocText = await getCleanSourceText(targetAccess)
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

  const buildMovePlan = useCallback(
    async (
      intent: ComposerMoveIntent,
      documentSnapshot?: ComposerDocument
    ): Promise<ComposerMovePlan> => {
      const latestDocument = documentSnapshot ?? composerDocumentRef.current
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
      const docText = await getCleanSourceText(sourceAccess)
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
      options: { origin?: ComposerHistoryOrigin } = {}
    ) => {
      const sourceAccess = await ensureSourceDocumentAccess(
        plan.source.docId,
        plan.source.range.from
      )
      const { text: sourceDocText, version: sourceVersion } =
        await getCleanSourceSnapshot(sourceAccess)

      const finalDocText = moveSourceRangeInDocument(
        sourceDocText,
        {
          from: plan.source.range.from,
          to: plan.source.range.to,
        },
        plan.target.insertAt
      )

      if (finalDocText === sourceDocText) {
        return false
      }

      const op = buildReplaceOp(sourceDocText, finalDocText)
      if (op.length === 0) {
        return false
      }
      await postSourceOps(
        plan.moveId,
        [{ docId: plan.source.docId, version: sourceVersion, op }],
        options.origin
      )
      await refreshVisibleSourceDocument(
        plan.source.docId,
        plan.target.insertAt
      )
      await waitForDocsSaved([plan.source.docId])
      return true
    },
    [
      ensureSourceDocumentAccess,
      postSourceOps,
      refreshVisibleSourceDocument,
      waitForDocsSaved,
    ]
  )

  const applyCrossDocumentMovePlan = useCallback(
    async (
      plan: ComposerMovePlan,
      options: { origin?: ComposerHistoryOrigin } = {}
    ) => {
      const sourceAccess = await ensureSourceDocumentAccess(
        plan.source.docId,
        plan.source.range.from
      )
      const { text: sourceDocText, version: sourceVersion } =
        await getCleanSourceSnapshot(sourceAccess)

      const targetAccess = await ensureSourceDocumentAccess(
        plan.target.docId,
        plan.target.insertAt
      )
      const { text: targetDocText, version: targetVersion } =
        await getCleanSourceSnapshot(targetAccess)

      const removal = removeSourceRange(sourceDocText, {
        from: plan.source.range.from,
        to: plan.source.range.to,
      })

      const finalTargetDocText = insertSourceRange(
        targetDocText,
        plan.target.insertAt,
        removal.movedSource
      )

      const sourceOp = buildReplaceOp(sourceDocText, removal.nextDocText)
      const targetOp = buildReplaceOp(targetDocText, finalTargetDocText)
      const ops = [
        {
          docId: plan.source.docId,
          version: sourceVersion,
          op: sourceOp,
        },
        {
          docId: plan.target.docId,
          version: targetVersion,
          op: targetOp,
        },
      ].filter(item => item.op.length > 0)

      if (ops.length === 0) {
        return { needsStructureRefetch: false }
      }
      await postSourceOps(plan.moveId, ops, options.origin)
      await refreshVisibleSourceDocument(
        plan.source.docId,
        plan.source.range.from
      )
      await refreshVisibleSourceDocument(
        plan.target.docId,
        plan.target.insertAt
      )
      await waitForDocsSaved(ops.map(item => item.docId))
      return {
        needsStructureRefetch: true,
      }
    },
    [
      ensureSourceDocumentAccess,
      postSourceOps,
      refreshVisibleSourceDocument,
      waitForDocsSaved,
    ]
  )

  const applyBuiltMovePlan = useCallback(
    async (
      plan: ComposerMovePlan,
      documentSnapshot?: ComposerDocument,
      options: { origin?: ComposerHistoryOrigin } = {}
    ): Promise<ComposerMutationResult> => {
      const latestDocument = documentSnapshot ?? composerDocumentRef.current
      if (!latestDocument) {
        throw createMutationError(
          'document-not-ready',
          'Composer document is not ready.'
        )
      }

      validateLatestMovePlanBlocks(latestDocument, plan)

      if (plan.source.docId === plan.target.docId) {
        const changed = await applySameDocumentMovePlan(plan, options)
        return { needsStructureRefetch: changed }
      }

      return await applyCrossDocumentMovePlan(plan, options)
    },
    [
      applyCrossDocumentMovePlan,
      applySameDocumentMovePlan,
      composerDocumentRef,
    ]
  )

  const applyMoveIntent = useCallback(
    async (
      intent: ComposerMoveIntent,
      documentSnapshot?: ComposerDocument,
      options: { origin?: ComposerHistoryOrigin } = {}
    ): Promise<{ plan: ComposerMovePlan; mutationResult: ComposerMutationResult }> => {
      const plan = await buildMovePlan(intent, documentSnapshot)
      const mutationResult = await applyBuiltMovePlan(
        plan,
        documentSnapshot,
        options
      )
      return { plan, mutationResult }
    },
    [applyBuiltMovePlan, buildMovePlan]
  )

  return {
    applyMoveIntent,
  }
}
