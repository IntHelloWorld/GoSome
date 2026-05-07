import { expressify } from '@overleaf/promise-utils'
import EditorController from '../../../../app/src/Features/Editor/EditorController.mjs'
import SessionManager from '../../../../app/src/Features/Authentication/SessionManager.mjs'

const SUPPORTED_CREATE_DOC_EXTENSION = /\.tex$/i

function isSafeDocPath(path) {
  if (typeof path !== 'string') {
    return false
  }

  const trimmed = path.trim()
  if (
    !trimmed ||
    trimmed.length > 240 ||
    trimmed.startsWith('/') ||
    trimmed.includes('..') ||
    !SUPPORTED_CREATE_DOC_EXTENSION.test(trimmed)
  ) {
    return false
  }

  return trimmed
    .split('/')
    .every(part => part.length > 0 && part.length < 150)
}

function toDocLines(content) {
  if (typeof content !== 'string') {
    return []
  }

  return content.replace(/\r\n/g, '\n').split('\n')
}

async function applyCreateDoc({ projectId, operation, userId }) {
  const path = operation.path?.trim()
  if (!isSafeDocPath(path)) {
    return {
      type: 'conflict',
      reason: 'Invalid or unsupported document path.',
    }
  }

  const result = await EditorController.promises.upsertDocWithPath(
    projectId,
    path,
    toDocLines(operation.content),
    'agent',
    userId
  )

  return {
    type: 'applied',
    entityId: result?.doc?._id?.toString?.() ?? result?.doc?._id,
  }
}

async function applyOperations(req, res) {
  const projectId = req.params.project_id
  const userId = SessionManager.getLoggedInUserId(req.session)
  const operations = Array.isArray(req.body?.operations)
    ? req.body.operations
    : []

  const applied = []
  const skipped = []
  const conflicts = []

  for (const operation of operations) {
    if (!operation?.id || typeof operation.type !== 'string') {
      conflicts.push({
        operationId: operation?.id ?? 'unknown',
        reason: 'Invalid operation shape.',
      })
      continue
    }

    if (operation.type !== 'create-doc') {
      skipped.push({
        operationId: operation.id,
        reason: `${operation.type} is not implemented yet.`,
      })
      continue
    }

    const result = await applyCreateDoc({ projectId, operation, userId })
    if (result.type === 'applied') {
      applied.push({
        operationId: operation.id,
        entityId: result.entityId,
      })
    } else {
      conflicts.push({
        operationId: operation.id,
        reason: result.reason,
      })
    }
  }

  res.json({ applied, skipped, conflicts })
}

export default {
  applyOperations: expressify(applyOperations),
}
