import { diffChars } from 'diff'
import { TextOperation } from 'overleaf-editor-core'

type RawTextScanOp =
  | number
  | string
  | { r: number }
  | { i: string }

function buildTextOperation(from: string, to: string) {
  const operation = new TextOperation()

  for (const diff of diffChars(from, to)) {
    if (diff.added) {
      operation.insert(diff.value)
    } else if (diff.removed) {
      operation.remove(diff.value.length)
    } else {
      operation.retain(diff.value.length)
    }
  }

  return operation
}

function applyTextOperation(
  source: string,
  operation: InstanceType<typeof TextOperation>
) {
  const rawOperation = operation.toJSON().textOperation as RawTextScanOp[]
  let cursor = 0
  let result = ''

  for (const op of rawOperation) {
    if (typeof op === 'number') {
      if (op > 0) {
        result += source.slice(cursor, cursor + op)
        cursor += op
      } else {
        cursor += -op
      }
      continue
    }

    if (typeof op === 'string') {
      result += op
      continue
    }

    if ('r' in op) {
      result += source.slice(cursor, cursor + op.r)
      cursor += op.r
      continue
    }

    result += op.i
  }

  if (cursor !== source.length) {
    throw new Error('Summary merge operation did not consume the whole source.')
  }

  return result
}

export function mergeSummaryDraftWithLatest(
  localEditBase: string,
  localDraft: string,
  latestPersisted: string
) {
  if (localEditBase === latestPersisted) {
    return localDraft
  }

  if (localEditBase === localDraft) {
    return latestPersisted
  }

  const localOperation = buildTextOperation(localEditBase, localDraft)
  const remoteOperation = buildTextOperation(localEditBase, latestPersisted)
  const [localOperationAfterRemote] = TextOperation.transform(
    localOperation,
    remoteOperation
  )

  return applyTextOperation(latestPersisted, localOperationAfterRemote)
}
