import DiffMatchPatch from 'diff-match-patch'
import Core from 'overleaf-editor-core'

const dmp = new DiffMatchPatch()

function buildTextOperation(from, to) {
  const operation = new Core.TextOperation()

  for (const [type, value] of dmp.diff_main(from, to)) {
    if (type === DiffMatchPatch.DIFF_INSERT) {
      operation.insert(value)
    } else if (type === DiffMatchPatch.DIFF_DELETE) {
      operation.remove(value.length)
    } else {
      operation.retain(value.length)
    }
  }

  return operation
}

function applyTextOperation(source, operation) {
  const rawOperation = operation.toJSON().textOperation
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

    if (Object.prototype.hasOwnProperty.call(op, 'r')) {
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

function mergeSummaryDraftWithLatest(localEditBase, localDraft, latestPersisted) {
  if (localEditBase === latestPersisted) {
    return localDraft
  }

  if (localEditBase === localDraft) {
    return latestPersisted
  }

  const localOperation = buildTextOperation(localEditBase, localDraft)
  const remoteOperation = buildTextOperation(localEditBase, latestPersisted)
  const [localOperationAfterRemote] = Core.TextOperation.transform(
    localOperation,
    remoteOperation
  )

  return applyTextOperation(latestPersisted, localOperationAfterRemote)
}

export { mergeSummaryDraftWithLatest }
