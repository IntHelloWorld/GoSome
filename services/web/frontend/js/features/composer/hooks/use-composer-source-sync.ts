import { useCallback, useEffect, useRef } from 'react'
import { EditorView } from '@codemirror/view'
import { useEditorManagerContext } from '@/features/ide-react/context/editor-manager-context'
import { useEditorOpenDocContext } from '@/features/ide-react/context/editor-open-doc-context'
import { useProjectStructureContext } from '@/features/block-structure'
import { useProjectBlocks } from '../context/project-blocks-context'
import type { ComposerBlock, ComposerDocument } from '../types/composer'
import { getComposerSourceIdentity } from '../types/composer'
import type { ComposerMovePlan } from '../types/composer-move'
import {
  canMoveBlock,
  type ComposerBlockMoveSlot,
  resolveMoveDestination,
} from '../utils/composer-block-move'
import { createComposerMovePlan } from '../utils/composer-move-plan'
import {
  dispatchFullDocumentChange,
  dispatchSourceChange,
  findSectionTitleRange,
  insertSourceRange,
  moveSourceRangeInDocument,
  removeSourceRange,
  replaceCaptionText,
} from '../utils/composer-source-edits'
import {
  expandParagraphMarkerDeletionRange,
  findSectionDeletionRange,
  getBlockSourceIdentity,
  getMovableBlockRange,
  getStoredSourceRange,
  resolveCurrentBlockSourceRange,
  resolveMoveTargetContext,
  resolveTargetInsertAt,
  type ComposerSourceRange,
} from '../utils/composer-source-ranges'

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
}

export type ComposerMutationErrorCode =
  | 'document-not-ready'
  | 'block-missing'
  | 'block-identity-changed'
  | 'block-source-missing'
  | 'target-missing'
  | 'target-identity-changed'
  | 'invalid-move-destination'
  | 'target-insert-invalid'
  | 'move-in-flight'
  | 'root-delete-forbidden'

export class ComposerMutationError extends Error {
  code: ComposerMutationErrorCode

  constructor(code: ComposerMutationErrorCode, message: string) {
    super(message)
    this.name = 'ComposerMutationError'
    this.code = code
  }
}

function createMutationError(
  code: ComposerMutationErrorCode,
  message: string
) {
  return new ComposerMutationError(code, message)
}

function sleep(ms: number) {
  return new Promise(resolve => window.setTimeout(resolve, ms))
}

const SOURCE_DOC_READY_TIMEOUT_MS = 5000
const SOURCE_DOC_SAVE_TIMEOUT_MS = 10000

interface ResolvedBlockSourceContext {
  view: EditorView
  docText: string
  range: ComposerSourceRange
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

async function waitForDocInView(
  getAttachedDocument: () => {
    docId: string | null
    viewReady: boolean
  },
  expectedDocId: string,
  timeoutMs = SOURCE_DOC_READY_TIMEOUT_MS
) {
  const startedAt = Date.now()
  while (true) {
    const attachedDocument = getAttachedDocument()

    if (attachedDocument.docId === expectedDocId && attachedDocument.viewReady) {
      break
    }

    if (Date.now() - startedAt > timeoutMs) {
      throw new Error('Timed out while loading the source document.')
    }
    await sleep(25)
  }

}

export function useComposerSourceSync(document: ComposerDocument | null) {
  const { openDocWithId, openDocs } = useEditorManagerContext()
  const { currentDocument } = useEditorOpenDocContext()
  const { normalizeDocumentMarkers } = useProjectStructureContext()
  const { deleteSummaryInDoc } = useProjectBlocks()
  const currentDocumentRef = useRef(currentDocument)
  const composerDocumentRef = useRef(document)

  useEffect(() => {
    currentDocumentRef.current = currentDocument
  }, [currentDocument])

  useEffect(() => {
    composerDocumentRef.current = document
  }, [document])

  const ensureDocReady = useCallback(
    async (docId: string, offset?: number) => {
      const activeDocument = currentDocumentRef.current
      const isExpectedDocAttached =
        activeDocument?.doc_id === docId && Boolean(activeDocument?.cm6?.view)

      if (!isExpectedDocAttached) {
        await openDocWithId(docId, {
          gotoOffset: offset ?? 0,
        })
      }
      await waitForDocInView(
        () => {
          const activeDocument = currentDocumentRef.current
          return {
            docId: activeDocument?.doc_id ?? null,
            viewReady: Boolean(activeDocument?.cm6?.view),
          }
        },
        docId
      )

      const activeView = currentDocumentRef.current?.cm6?.view
      if (!activeView) {
        throw new Error('The source document is not attached to the active editor yet.')
      }

      normalizeDocumentMarkers(activeView)
      return activeView
    },
    [normalizeDocumentMarkers, openDocWithId]
  )

  const resolveLatestBlockSourceContext = useCallback(
    async (block: ComposerBlock): Promise<ResolvedBlockSourceContext> => {
      const identity = getBlockSourceIdentity(block)
      if (!identity) {
        console.warn('[ComposerSourceSync] Block has no source identity', {
          blockId: block.id,
          blockType: block.type,
          blockIdentity: block.identity,
          blockDocId: block.docId,
          blockParentId: block.parentId,
          blockHostDocId: block.type === 'file' ? block.hostDocId : undefined,
          blockSourceLinks: block.sourceLinks,
        })
        throw createMutationError(
          'block-source-missing',
          'This block has no source document to update.'
        )
      }

      const fallbackRange = getStoredSourceRange(block)
      const preferredOffset =
        fallbackRange?.docId === identity.docId ? fallbackRange.from : block.from
      const view = await ensureDocReady(identity.docId, preferredOffset)
      const docText = view.state.doc.toString()
      const range = resolveCurrentBlockSourceRange(docText, block)

      if (!range) {
        console.warn('[ComposerSourceSync] Block source range not found', {
          blockId: block.id,
          blockType: block.type,
          blockIdentity: block.identity,
          blockDocId: block.docId,
          blockParentId: block.parentId,
          blockHostDocId: block.type === 'file' ? block.hostDocId : undefined,
          blockSourceLinks: block.sourceLinks,
          resolvedIdentity: identity,
          fallbackRange,
          preferredOffset,
          openedDocId: identity.docId,
          docTextLength: docText.length,
        })
        throw createMutationError(
          'block-source-missing',
          'This block has no source range to update.'
        )
      }

      return {
        view,
        docText,
        range,
      }
    },
    [ensureDocReady]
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

      const fallbackRange = getStoredSourceRange(targetBlock)
      const targetOffset =
        fallbackRange?.docId === targetDocId ? fallbackRange.from : targetBlock.from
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

  const waitForDocsSaved = useCallback(
    async (docIds: string[], timeoutMs = SOURCE_DOC_SAVE_TIMEOUT_MS) => {
      const pendingDocIds = new Set(docIds.filter(Boolean))
      if (pendingDocIds.size === 0) {
        return
      }

      const isDocUnsaved = (docId: string) =>
        openDocs.unsavedDocs().some(doc => doc.doc_id === docId)

      const startedAt = Date.now()

      while (pendingDocIds.size > 0) {
        for (const docId of Array.from(pendingDocIds)) {
          if (!isDocUnsaved(docId)) {
            pendingDocIds.delete(docId)
          }
        }

        if (pendingDocIds.size === 0) {
          return
        }

        if (Date.now() - startedAt > timeoutMs) {
          throw new Error('Timed out while waiting for the source document to save.')
        }

        await sleep(50)
      }
    },
    [openDocs]
  )

  const applyMutation = useCallback(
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

      if (
        latestBlock.type !== block.type ||
        latestBlock.identity.kind !== block.identity.kind ||
        latestBlock.identity.id !== block.identity.id
      ) {
        throw createMutationError(
          'block-identity-changed',
          'This block changed while the command was pending.'
        )
      }

      const { view: activeView, docText: currentDocText, range } =
        await resolveLatestBlockSourceContext(latestBlock)

      if (mutation.type === 'rename-section') {
        if (latestBlock.type !== 'section' && latestBlock.type !== 'subsection') {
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
        latestBlock.type === 'subsection'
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
      deleteSummaryInDoc,
      resolveLatestBlockSourceContext,
      waitForDocsSaved,
    ]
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

      if (
        latestDraggedBlock.type !== draggedBlock.type ||
        latestDraggedBlock.identity.kind !== draggedBlock.identity.kind ||
        latestDraggedBlock.identity.id !== draggedBlock.identity.id
      ) {
        throw createMutationError(
          'block-identity-changed',
          'This block changed while the command was pending.'
        )
      }

      if (
        latestTargetBlock.type !== targetBlock.type ||
        latestTargetBlock.identity.kind !== targetBlock.identity.kind ||
        latestTargetBlock.identity.id !== targetBlock.identity.id
      ) {
        throw createMutationError(
          'target-identity-changed',
          'The target block changed while the command was pending.'
        )
      }

      if (!canMoveBlock(latestDocument, latestDraggedBlock, latestTargetBlock, slot)) {
        throw createMutationError(
          'invalid-move-destination',
          'This block cannot be moved to the requested target.'
        )
      }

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

      if (
        latestDraggedBlock.type !== plan.source.blockIdentity.type ||
        latestDraggedBlock.identity.kind !== plan.source.blockIdentity.kind ||
        latestDraggedBlock.identity.id !== plan.source.blockIdentity.id
      ) {
        throw createMutationError(
          'block-identity-changed',
          'This block changed while the command was pending.'
        )
      }

      if (
        latestTargetBlock.type !== plan.target.blockIdentity.type ||
        latestTargetBlock.identity.kind !== plan.target.blockIdentity.kind ||
        latestTargetBlock.identity.id !== plan.target.blockIdentity.id
      ) {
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

          if (
            !latestSourceRange ||
            latestSourceRange.docId !== plan.source.docId ||
            latestSourceRange.from !== plan.source.range.from ||
            latestSourceRange.to !== plan.source.range.to
          ) {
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

        if (
          !latestSourceRange ||
          latestSourceRange.docId !== plan.source.docId ||
          latestSourceRange.from !== plan.source.range.from ||
          latestSourceRange.to !== plan.source.range.to
        ) {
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
            console.error('[ComposerSourceSync] Failed to restore move source:', restoreError)
          }
        }

        throw error
      }
    },
    [ensureDocReady, waitForDocsSaved]
  )

  return {
    applyMutation,
    prepareMovePlan,
    applyMovePlan,
  }
}
