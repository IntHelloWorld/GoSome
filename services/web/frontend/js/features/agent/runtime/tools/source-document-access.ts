import {
  dispatchFullTextReplacement,
  joinDocument,
} from './source-utils'
import type {
  SourceDocumentAccess,
  SourceDocumentAccessContext,
} from './types'

export async function ensureSourceDocumentAccess(
  context: SourceDocumentAccessContext,
  docId: string,
  path?: string
): Promise<SourceDocumentAccess> {
  const { currentDocument, openDocs } = context

  if (currentDocument?.doc_id === docId && currentDocument.cm6?.view) {
    const view = currentDocument.cm6.view
    return {
      docId,
      path,
      text: view.state.doc.toString(),
      applyFullText(nextText) {
        view.dispatch({
          changes: {
            from: 0,
            to: view.state.doc.length,
            insert: nextText,
          },
        })
      },
    }
  }

  const document = openDocs.getDocument(docId)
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
    applyFullText(nextText) {
      dispatchFullTextReplacement(document, nextText)
    },
  }
}
