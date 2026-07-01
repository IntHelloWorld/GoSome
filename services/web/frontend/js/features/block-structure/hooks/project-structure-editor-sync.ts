import { Transaction } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'
import type { DocumentContainer } from '@/features/ide-react/editor/document-container'

const STRUCTURE_NORMALIZATION_SAVE_TIMEOUT_MS = 10000
const STRUCTURE_NORMALIZATION_EDITOR_SYNC_TIMEOUT_MS = 1000

function sleep(ms: number) {
  return new Promise(resolve => window.setTimeout(resolve, ms))
}

export async function waitForEditorTextAfterNormalization(
  editorView: EditorView,
  params: {
    previousText: string
    expectedText: string
    timeoutMs?: number
  }
) {
  const timeoutMs =
    params.timeoutMs ?? STRUCTURE_NORMALIZATION_EDITOR_SYNC_TIMEOUT_MS
  const startedAt = Date.now()

  while (Date.now() - startedAt <= timeoutMs) {
    const currentText = editorView.state.doc.toString()
    if (currentText === params.expectedText) {
      return 'expected'
    }
    if (currentText !== params.previousText) {
      return 'changed'
    }
    await sleep(25)
  }

  return 'unchanged'
}

export function isUserInputTransaction(transaction: Transaction) {
  const userEvent = transaction.annotation(Transaction.userEvent)
  return (
    userEvent?.startsWith('input') === true ||
    userEvent?.startsWith('delete') === true
  )
}

export async function waitForDocumentClean(
  document: DocumentContainer,
  timeoutMs = STRUCTURE_NORMALIZATION_SAVE_TIMEOUT_MS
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
