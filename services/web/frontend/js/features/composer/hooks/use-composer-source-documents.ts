import { useCallback, type MutableRefObject } from 'react'
import { EditorView } from '@codemirror/view'
import type { DocumentContainer } from '@/features/ide-react/editor/document-container'
import type { Doc } from '../../../../../types/doc'
import { useProjectContext } from '@/shared/context/project-context'
import {
  clearProjectSourceDocumentCache,
  fetchProjectSourceDocumentFresh,
} from '@/features/block-structure/utils/project-source-documents'
import {
  isComposerFileBlock,
  type ComposerBlock,
} from '../types/composer'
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

const SOURCE_DOC_SAVE_TIMEOUT_MS = 10000

interface OpenDoc {
  doc_id: string
}

interface OpenDocs {
  getDocument: (docId: string) => DocumentContainer | undefined
  unsavedDocs: () => OpenDoc[]
}

export interface ResolvedBlockSourceAccess {
  access: ComposerSourceDocumentAccess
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

export function useComposerSourceDocuments(params: {
  currentDocumentRef: MutableRefObject<DocumentContainer | null>
  openDocWithId: (
    docId: string,
    options?: { gotoOffset?: number; forceReopen?: boolean }
  ) => Promise<Doc | undefined>
  openDocs: OpenDocs
  normalizeDocumentMarkers: (view: EditorView) => void
}) {
  const {
    currentDocumentRef,
    normalizeDocumentMarkers,
    openDocWithId,
    openDocs,
  } = params
  const { projectId } = useProjectContext()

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
        const sourceDocument = await fetchProjectSourceDocumentFresh(
          projectId,
          docId
        )
        if (sourceDocument.version === undefined) {
          throw new Error('The source document version is not available.')
        }
        return {
          docId,
          text: sourceDocument.content,
          version: sourceDocument.version,
          isVisible: false,
          applyFullText() {
            throw new Error(
              'Cannot apply source text directly without an editor document.'
            )
          },
        }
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

  const resolveLatestBlockSourceAccess = useCallback(
    async (block: ComposerBlock): Promise<ResolvedBlockSourceAccess> => {
      const identity = getBlockSourceIdentity(block)
      if (!identity) {
        console.warn('[ComposerSourceSync] Block has no source identity', {
          blockId: block.id,
          blockType: block.type,
          blockIdentity: block.identity,
          blockDocId: block.docId,
          blockParentId: block.parentId,
          blockHostDocId: isComposerFileBlock(block) ? block.hostDocId : undefined,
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
      const access = await ensureSourceDocumentAccess(
        identity.docId,
        preferredOffset
      )
      let resolvedAccess = access
      let docText = access.text
      if (access.document) {
        await waitForDocumentClean(access.document)
        const snapshot = access.document.getSnapshot()
        const version = access.document.getVersion()
        if (snapshot === undefined || version === undefined) {
          throw createMutationError(
            'document-not-ready',
            'The source document is not ready.'
          )
        }
        resolvedAccess = {
          ...access,
          text: snapshot,
          version,
        }
        docText = snapshot
      }
      const range = resolveCurrentBlockSourceRange(docText, block)

      if (!range) {
        console.warn('[ComposerSourceSync] Block source range not found', {
          blockId: block.id,
          blockType: block.type,
          blockIdentity: block.identity,
          blockDocId: block.docId,
          blockParentId: block.parentId,
          blockHostDocId: isComposerFileBlock(block) ? block.hostDocId : undefined,
          blockSourceLinks: block.sourceLinks,
          resolvedIdentity: identity,
          fallbackRange,
          preferredOffset,
          docTextLength: docText.length,
        })
        throw createMutationError(
          'block-source-missing',
          'This block has no source range to update.'
        )
      }

      return {
        access: resolvedAccess,
        docText,
        range,
      }
    },
    [ensureSourceDocumentAccess]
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
    ensureSourceDocumentAccess,
    refreshVisibleSourceDocument,
    resolveLatestBlockSourceAccess,
    waitForDocsSaved,
  }
}
