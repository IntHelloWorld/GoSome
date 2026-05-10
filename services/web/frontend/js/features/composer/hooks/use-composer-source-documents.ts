import { useCallback, type MutableRefObject } from 'react'
import { EditorView } from '@codemirror/view'
import type { DocumentContainer } from '@/features/ide-react/editor/document-container'
import type { Doc } from '../../../../../types/doc'
import { findEntityByPath } from '@/features/file-tree/util/path'
import { useFileTreeData } from '@/shared/context/file-tree-data-context'
import { useProjectContext } from '@/shared/context/project-context'
import {
  clearProjectSourceDocumentCache,
  fetchProjectSourceDocumentFresh,
} from '@/features/block-structure/utils/project-source-documents'
import type { ComposerBlock, ComposerDocument } from '../types/composer'
import {
  getBlockSourceIdentity,
  getStoredSourceRange,
  resolveCurrentBlockSourceRange,
  type ComposerSourceRange,
} from '../utils/composer-source-ranges'
import {
  buildReplaceOp,
  dispatchDocumentTextReplacement,
} from '../utils/composer-source-edits'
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
  version: number
  isVisible: boolean
  view?: EditorView
  document?: DocumentContainer
  applyFullText: (nextText: string) => void
}

function sleep(ms: number) {
  return new Promise(resolve => window.setTimeout(resolve, ms))
}

export async function waitForDocumentClean(
  document: DocumentContainer,
  timeoutMs = SOURCE_DOC_SAVE_TIMEOUT_MS
) {
  const startedAt = Date.now()
  document.flush()

  while (document.hasBufferedOps()) {
    if (Date.now() - startedAt > timeoutMs) {
      throw new Error('Timed out while waiting for the source document to save.')
    }
    await sleep(50)
    document.flush()
  }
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
  const { projectId } = useProjectContext()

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
        const version = activeDocument.getVersion()
        if (version === undefined) {
          throw new Error('The source document version is not available.')
        }

        normalizeDocumentMarkers(activeView)
        return {
          docId,
          text: activeView.state.doc.toString(),
          version,
          isVisible: true,
          view: activeView,
          document: activeDocument,
          applyFullText(nextText) {
            clearProjectSourceDocumentCache(projectId, docId)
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
      await waitForDocumentClean(document)
      const snapshot = document.getSnapshot()
      if (snapshot === undefined) {
        throw new Error('The source document snapshot is not available.')
      }
      const version = document.getVersion()
      if (version === undefined) {
        throw new Error('The source document version is not available.')
      }

      return {
        docId,
        text: snapshot,
        version,
        isVisible: false,
        document,
        applyFullText(nextText) {
          const ops = buildReplaceOp(document.getSnapshot() ?? snapshot, nextText)
          if (ops.length === 0) {
            return
          }
          clearProjectSourceDocumentCache(projectId, docId)
          document.submitOp(...ops)
          document.flush()
        },
      }
    },
    [currentDocumentRef, normalizeDocumentMarkers, openDocs, projectId]
  )

  const refreshVisibleSourceDocument = useCallback(
    async (docId: string, offset?: number) => {
      const activeDocument = currentDocumentRef.current
      if (activeDocument?.doc_id !== docId) {
        return
      }

      await waitForDocumentClean(activeDocument)
      await openDocWithId(docId, {
        gotoOffset: offset ?? 0,
        forceReopen: true,
      })
      clearProjectSourceDocumentCache(projectId, docId)
    },
    [currentDocumentRef, openDocWithId, projectId]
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
    async (
      docIds: string[],
      expectedTexts?: Map<string, string>,
      timeoutMs = SOURCE_DOC_SAVE_TIMEOUT_MS
    ) => {
      const pendingDocIds = new Set(docIds.filter(Boolean))
      if (pendingDocIds.size === 0) {
        return
      }

      const startedAt = Date.now()
      await sleep(0)
      const verifiedDocIds = new Set<string>()

      while (pendingDocIds.size > 0) {
        for (const docId of Array.from(pendingDocIds)) {
          const document = openDocs.getDocument(docId)
          document?.flush()
          const isUnsaved = openDocs
            .unsavedDocs()
            .some(doc => doc.doc_id === docId)

          if (document?.hasBufferedOps() || isUnsaved) {
            continue
          }

          const expectedText = expectedTexts?.get(docId)
          if (expectedText !== undefined && !verifiedDocIds.has(docId)) {
            if (document?.getSnapshot() === expectedText) {
              verifiedDocIds.add(docId)
            } else {
              try {
                const savedDoc = await fetchProjectSourceDocumentFresh(
                  projectId,
                  docId
                )
                if (savedDoc.content !== expectedText) {
                  continue
                }
                verifiedDocIds.add(docId)
              } catch (error) {
                console.warn(
                  '[ComposerSourceSync] Failed to verify saved source document:',
                  error
                )
                continue
              }
            }
          }

          if (expectedText !== undefined && !verifiedDocIds.has(docId)) {
            continue
          }

          clearProjectSourceDocumentCache(projectId, docId)
          pendingDocIds.delete(docId)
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
    [openDocs, projectId]
  )

  return {
    ensureDocReady,
    ensureSourceDocumentAccess,
    refreshVisibleSourceDocument,
    resolveLatestBlockSourceContext,
    waitForDocsSaved,
  }
}
