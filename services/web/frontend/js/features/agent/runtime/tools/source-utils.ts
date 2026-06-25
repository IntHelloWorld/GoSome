import type { AnyOperation } from '../../../../../../types/change'
import type { BackgroundDocument } from './types'
import type { AgentOperationOrigin } from '../../types/agent'
import { ERROR_TYPE, fatalAgentError } from '../agent-errors'
export { createId } from '../../utils/create-id'

export function normalizePath(path: string) {
  return path.replace(/^\/+/, '')
}

export function normalizeProjectPath(path: string) {
  return path.replace(/^\/+/, '')
}

export function buildReplaceOp(
  oldText: string,
  nextText: string
): AnyOperation[] {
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

export function joinDocument(document: BackgroundDocument) {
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

export function dispatchFullTextReplacement(
  document: BackgroundDocument,
  nextText: string,
  options: { origin?: AgentOperationOrigin } = {}
) {
  const snapshot = document.getSnapshot()
  if (snapshot === undefined) {
    throw fatalAgentError(
      ERROR_TYPE.DOCUMENT_SNAPSHOT_UNAVAILABLE,
      'The source document snapshot is not available.'
    )
  }

  const ops = buildReplaceOp(snapshot, nextText)
  if (!ops.length) {
    return
  }

  if (options.origin) {
    document.submitOpWithOptions(ops, { origin: options.origin })
  } else {
    document.submitOp(...ops)
  }
  document.flush()
}

export function getLineNumberAtOffset(text: string, offset: number) {
  return text.slice(0, offset).split('\n').length
}

export function numberSourceLines(source: string, startLineNumber = 1) {
  return source
    .split('\n')
    .map((line, index) => `${startLineNumber + index}: ${line}`)
    .join('\n')
}
