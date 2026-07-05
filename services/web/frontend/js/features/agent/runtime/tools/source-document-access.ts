import {
  dispatchFullTextReplacement,
  joinDocument,
} from './source-utils'
import { composerHistoryOriginAnnotation } from '@/features/composer/utils/composer-editor-annotations'
import type {
  SourceDocumentAccess,
  SourceDocumentAccessContext,
} from './types'
import type { AgentOperationOrigin } from '../../types/agent'
import { ERROR_TYPE, fatalAgentError, retryableAgentError } from '../agent-errors'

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
    throw retryableAgentError(
      ERROR_TYPE.DOCUMENT_SAVE_TIMEOUT,
      'Timed out waiting for the source document edit to save.'
    )
  }
}

function syncActiveEditorFromDocumentSnapshot(
  context: SourceDocumentAccessContext,
  docId: string,
  text: string,
  options: { origin?: AgentOperationOrigin } = {}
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
    'remote',
    options.origin ? [composerHistoryOriginAnnotation.of(options.origin)] : []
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
    throw fatalAgentError(
      ERROR_TYPE.BACKGROUND_DOCUMENT_OPEN_FAILED,
      'Unable to open the source document in the background.'
    )
  }

  await joinDocument(document)
  const snapshot = document.getSnapshot()
  const version = document.getVersion()
  if (snapshot === undefined || version === undefined) {
    throw fatalAgentError(
      ERROR_TYPE.DOCUMENT_SNAPSHOT_UNAVAILABLE,
      'The source document snapshot is not available.'
    )
  }

  return {
    docId,
    path,
    text: snapshot,
    version,
    getLatestSnapshot() {
      const latestText = document.getSnapshot()
      const latestVersion = document.getVersion()
      if (latestText === undefined || latestVersion === undefined) {
        throw fatalAgentError(
          ERROR_TYPE.DOCUMENT_SNAPSHOT_UNAVAILABLE,
          'The source document snapshot is not available.'
        )
      }
      return {
        text: latestText,
        version: latestVersion,
      }
    },
    async applyFullText(nextText, options) {
      const latestVersion = document.getVersion()
      if (latestVersion === undefined) {
        throw fatalAgentError(
          ERROR_TYPE.DOCUMENT_SNAPSHOT_UNAVAILABLE,
          'The source document version is not available.'
        )
      }
      if (latestVersion !== version) {
        throw fatalAgentError(
          ERROR_TYPE.REVIEW_CONFLICT,
          'The source document changed while Agent was preparing this edit. Another user may be editing this project. Please refresh the Agent context and try again.'
        )
      }
      dispatchFullTextReplacement(document, nextText, options)
      await awaitSavedOpenDocumentOps(context)
      syncActiveEditorFromDocumentSnapshot(
        context,
        docId,
        document.getSnapshot() ?? nextText,
        options
      )
    },
  }
}
