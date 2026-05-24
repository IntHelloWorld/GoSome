import {
  dispatchFullTextReplacement,
  joinDocument,
} from './source-utils'
import type {
  SourceDocumentAccess,
  SourceDocumentAccessContext,
} from './types'

async function awaitSavedOpenDocumentOps(
  context: SourceDocumentAccessContext,
  timeoutMs = 5000
) {
  const abortController = new AbortController()
  let timedOut = false
  const timeout = globalThis.setTimeout(() => {
    timedOut = true
    abortController.abort()
  }, timeoutMs)

  try {
    await context.openDocs.awaitBufferedOps(abortController.signal)
  } finally {
    globalThis.clearTimeout(timeout)
  }

  if (timedOut) {
    throw new Error('Timed out waiting for the source document edit to save.')
  }
}

function syncActiveEditorFromDocumentSnapshot(
  context: SourceDocumentAccessContext,
  docId: string,
  text: string
) {
  const editor = context.currentDocument?.doc_id === docId
    ? context.currentDocument.cm6
    : undefined
  if (!editor || editor.getValue() === text) {
    return
  }

  editor.cmChange(
    {
      from: 0,
      to: editor.view.state.doc.length,
      insert: text,
    },
    'remote'
  )
}

export async function ensureSourceDocumentAccess(
  context: SourceDocumentAccessContext,
  docId: string,
  path?: string
): Promise<SourceDocumentAccess> {
  const { currentDocument, openDocs } = context

  const document =
    currentDocument?.doc_id === docId
      ? currentDocument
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
    path,
    text: snapshot,
    async applyFullText(nextText) {
      dispatchFullTextReplacement(document, nextText)
      await awaitSavedOpenDocumentOps(context)
      syncActiveEditorFromDocumentSnapshot(
        context,
        docId,
        document.getSnapshot() ?? nextText
      )
    },
  }
}
