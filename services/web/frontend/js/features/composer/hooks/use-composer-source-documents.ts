import { useCallback, type MutableRefObject } from 'react'
import { EditorView } from '@codemirror/view'
import type { DocumentContainer } from '@/features/ide-react/editor/document-container'
import type { Doc } from '../../../../../types/doc'
import type { AnyOperation } from '../../../../../types/change'
import { findEntityByPath } from '@/features/file-tree/util/path'
import { useFileTreeData } from '@/shared/context/file-tree-data-context'
import type { ComposerBlock, ComposerDocument } from '../types/composer'
import {
  getBlockSourceIdentity,
  getStoredSourceRange,
  resolveCurrentBlockSourceRange,
  type ComposerSourceRange,
} from '../utils/composer-source-ranges'
import { dispatchDocumentTextReplacement } from '../utils/composer-source-edits'
import { createMutationError } from './composer-source-sync-errors'

const SOURCE_DOC_READY_TIMEOUT_MS = 5000
const SOURCE_DOC_SAVE_TIMEOUT_MS = 10000

interface OpenDoc {
  doc_id: string
}

interface OpenDocs {
  getDocument: (docId: string) => DocumentContainer | undefined
  unsavedDocs: () => OpenDoc[]
}

export interface ResolvedBlockSourceContext {
  view: EditorView
  docText: string
  range: ComposerSourceRange
}

export interface ComposerSourceDocumentAccess {
  docId: string
  text: string
  isVisible: boolean
  view?: EditorView
  document?: DocumentContainer
  applyFullText: (nextText: string) => void
}

function sleep(ms: number) {
  return new Promise(resolve => window.setTimeout(resolve, ms))
}

function buildReplaceOp(oldText: string, nextText: string): AnyOperation[] {
  if (oldText === nextText) {
    return []
  }

  let prefixLength = 0
  const maxPrefixLength = Math.min(oldText.length, nextText.length)
  while (
    prefixLength < maxPrefixLength &&
    oldText[prefixLength] === nextText[prefixLength]
  ) {
    prefixLength += 1
  }

  let suffixLength = 0
  const maxSuffixLength = Math.min(
    oldText.length - prefixLength,
    nextText.length - prefixLength
  )
  while (
    suffixLength < maxSuffixLength &&
    oldText[oldText.length - suffixLength - 1] ===
      nextText[nextText.length - suffixLength - 1]
  ) {
    suffixLength += 1
  }

  const deletedText = oldText.slice(prefixLength, oldText.length - suffixLength)
  const insertedText = nextText.slice(prefixLength, nextText.length - suffixLength)
  const ops: AnyOperation[] = []

  if (deletedText) {
    ops.push({ p: prefixLength, d: deletedText })
  }
  if (insertedText) {
    ops.push({ p: prefixLength, i: insertedText })
  }

  return ops
}

function joinDocument(document: DocumentContainer) {
  return new Promise<void>((resolve, reject) => {
    document.join(error => {
      if (error) {
        reject(error)
        return
      }
      resolve()
    })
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
      console.warn('[ComposerSourceSync] Timed out waiting for source document', {
        expectedDocId,
        attachedDocument,
        elapsedMs: Date.now() - startedAt,
      })
      throw new Error('Timed out while loading the source document.')
    }
    await sleep(25)
  }
}

export function useComposerSourceDocuments(params: {
  currentDocumentRef: MutableRefObject<DocumentContainer | null>
  composerDocumentRef: MutableRefObject<ComposerDocument | null>
  openDocWithId: (
    docId: string,
    options?: { gotoOffset?: number; forceReopen?: boolean }
  ) => Promise<Doc | undefined>
  openDoc: (
    document: Doc,
    options?: { gotoOffset?: number; forceReopen?: boolean }
  ) => Promise<Doc | undefined>
  openDocs: OpenDocs
  normalizeDocumentMarkers: (view: EditorView) => void
}) {
  const {
    composerDocumentRef,
    currentDocumentRef,
    normalizeDocumentMarkers,
    openDoc,
    openDocWithId,
    openDocs,
  } = params
  const { fileTreeData } = useFileTreeData()

  const ensureDocReady = useCallback(
    async (docId: string, offset?: number) => {
      const activeDocument = currentDocumentRef.current
      const isExpectedDocAttached =
        activeDocument?.doc_id === docId && Boolean(activeDocument?.cm6?.view)

      if (!isExpectedDocAttached) {
        const openedDoc = await openDocWithId(docId, {
          gotoOffset: offset ?? 0,
          forceReopen: true,
        })

        if (!openedDoc) {
          const sourceDocument =
            composerDocumentRef.current?.sourceDocuments[docId] ?? null
          const lookupPath = sourceDocument?.path?.replace(/^\/+/, '') ?? null
          const pathMatch =
            lookupPath && fileTreeData
              ? findEntityByPath(fileTreeData, lookupPath)
              : null

          if (pathMatch?.type === 'doc') {
            await openDoc(pathMatch.entity, {
              gotoOffset: offset ?? 0,
              forceReopen: true,
            })
          }
        }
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
        throw new Error(
          'The source document is not attached to the active editor yet.'
        )
      }

      normalizeDocumentMarkers(activeView)
      return activeView
    },
    [
      composerDocumentRef,
      currentDocumentRef,
      fileTreeData,
      normalizeDocumentMarkers,
      openDoc,
      openDocWithId,
    ]
  )

  const ensureSourceDocumentAccess = useCallback(
    async (
      docId: string,
      offset?: number
    ): Promise<ComposerSourceDocumentAccess> => {
      void offset
      const activeDocument = currentDocumentRef.current
      const activeView =
        activeDocument?.doc_id === docId ? activeDocument.cm6?.view : undefined

      if (activeView) {
        normalizeDocumentMarkers(activeView)
        return {
          docId,
          text: activeView.state.doc.toString(),
          isVisible: true,
          view: activeView,
          document: activeDocument,
          applyFullText(nextText) {
            dispatchDocumentTextReplacement(activeView, nextText)
          },
        }
      }

      const document =
        activeDocument?.doc_id === docId
          ? activeDocument
          : openDocs.getDocument(docId)
      if (!document) {
        throw new Error('Unable to open the source document in the background.')
      }

      await joinDocument(document)
      const snapshot = document.getSnapshot()
      if (snapshot === undefined) {
        throw new Error('The source document snapshot is not available.')
      }

      return {
        docId,
        text: snapshot,
        isVisible: false,
        document,
        applyFullText(nextText) {
          const ops = buildReplaceOp(document.getSnapshot() ?? snapshot, nextText)
          if (ops.length === 0) {
            return
          }
          document.submitOp(...ops)
          document.flush()
        },
      }
    },
    [currentDocumentRef, normalizeDocumentMarkers, openDocs]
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
          throw new Error(
            'Timed out while waiting for the source document to save.'
          )
        }

        await sleep(50)
      }
    },
    [openDocs]
  )

  return {
    ensureDocReady,
    ensureSourceDocumentAccess,
    resolveLatestBlockSourceContext,
    waitForDocsSaved,
  }
}
