const logger = require('@overleaf/logger')
const LockManager = require('./LockManager')
const UpdateManager = require('./UpdateManager')
const DocumentManager = require('./DocumentManager')

const MAX_OPS = 2
const MAX_OP_COMPONENTS = 1000
const MAX_OP_JSON_BYTES = 1024 * 1024
const BLOCK_ID_PLACEHOLDER_REGEX = /@blockid:__composer_id_[1-9][0-9]*__/

class VersionConflictError extends Error {
  constructor(docId) {
    super('Version conflict')
    this.name = 'VersionConflictError'
    this.docId = docId
  }
}

class RestoreFailedError extends Error {
  constructor(docId, cause) {
    super('Failed to restore source op batch')
    this.name = 'RestoreFailedError'
    this.docId = docId
    this.cause = cause
  }
}

class ValidationError extends Error {
  constructor(message) {
    super(message)
    this.name = 'ValidationError'
  }
}

function validateSourceOpsRequest({ moveId, ops }) {
  if (typeof moveId !== 'string' || moveId.length === 0) {
    throw new ValidationError('Invalid moveId')
  }
  if (!Array.isArray(ops) || ops.length < 1 || ops.length > MAX_OPS) {
    throw new ValidationError('Invalid ops')
  }

  const seenDocIds = new Set()
  for (const item of ops) {
    if (!item || typeof item.docId !== 'string' || item.docId.length === 0) {
      throw new ValidationError('Invalid docId')
    }
    if (seenDocIds.has(item.docId)) {
      throw new ValidationError('Duplicate docId')
    }
    seenDocIds.add(item.docId)

    if (!Number.isInteger(item.version) || item.version < 0) {
      throw new ValidationError('Invalid version')
    }
    if (!Array.isArray(item.op) || item.op.length === 0) {
      throw new ValidationError('Invalid op')
    }
    if (item.op.length > MAX_OP_COMPONENTS) {
      throw new ValidationError('Op too large')
    }
    if (Buffer.byteLength(JSON.stringify(item.op), 'utf8') > MAX_OP_JSON_BYTES) {
      throw new ValidationError('Op too large')
    }
    for (const component of item.op) {
      if (
        component &&
        typeof component.i === 'string' &&
        BLOCK_ID_PLACEHOLDER_REGEX.test(component.i)
      ) {
        throw new ValidationError('Unallocated composer block id placeholder')
      }
    }
  }
}

function validateSourceOpsOrigin(origin) {
  if (origin === undefined) {
    return
  }
  if (
    !origin ||
    typeof origin !== 'object' ||
    (origin.kind !== 'agent-turn' && origin.kind !== 'agent-rollback')
  ) {
    throw new ValidationError('Invalid origin')
  }
}

function buildReplaceOp(oldText, nextText) {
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
  const op = []
  if (deletedText) {
    op.push({ p: prefixLength, d: deletedText })
  }
  if (insertedText) {
    op.push({ p: prefixLength, i: insertedText })
  }
  return op
}

function getDocText(doc) {
  if (!Array.isArray(doc.lines)) {
    throw new Error('Document is not a text document')
  }
  return doc.lines.join('\n')
}

async function lockDocsAndDo(projectId, docIds, fn) {
  const uniqueDocIds = [...new Set(docIds)].sort()
  const locks = []

  try {
    for (const docId of uniqueDocIds) {
      locks.push([docId, await LockManager.promises.getLock(docId)])
    }

    for (const docId of uniqueDocIds) {
      await UpdateManager.promises.processOutstandingUpdates(projectId, docId)
    }

    return await fn()
  } finally {
    for (const [docId, lockValue] of locks.reverse()) {
      await LockManager.promises.releaseLock(docId, lockValue)
    }
  }
}

async function getCurrentDocs(projectId, ops) {
  const docs = new Map()
  for (const { docId } of ops) {
    docs.set(docId, await DocumentManager.promises.getDoc(projectId, docId))
  }
  return docs
}

function buildStrictOpMeta(moveId, origin) {
  return {
    ...(origin ? { origin } : { source: moveId }),
    strictVersion: true,
  }
}

async function applyStrictOp(projectId, docId, version, op, moveId, origin) {
  await UpdateManager.promises.applyUpdate(projectId, docId, {
    doc: docId,
    v: version,
    op,
    meta: buildStrictOpMeta(moveId, origin),
  })
}

async function restoreAppliedOps(projectId, moveId, originals, appliedDocIds) {
  for (const docId of appliedDocIds.reverse()) {
    const original = originals.get(docId)
    const current = await DocumentManager.promises.getDoc(projectId, docId)
    const restoreOp = buildReplaceOp(getDocText(current), original.text)
    if (restoreOp.length === 0) {
      continue
    }

    try {
      await applyStrictOp(
        projectId,
        docId,
        current.version,
        restoreOp,
        `${moveId}:rollback`
      )
    } catch (error) {
      throw new RestoreFailedError(docId, error)
    }
  }
}

async function applySourceOps(projectId, request) {
  validateSourceOpsRequest(request)
  validateSourceOpsOrigin(request.origin)
  const { moveId, ops, origin } = request

  return await lockDocsAndDo(
    projectId,
    ops.map(item => item.docId),
    async () => {
      const docs = await getCurrentDocs(projectId, ops)
      const originals = new Map()

      for (const item of ops) {
        const doc = docs.get(item.docId)
        if (doc.version !== item.version) {
          throw new VersionConflictError(item.docId)
        }
        originals.set(item.docId, {
          version: doc.version,
          text: getDocText(doc),
        })
      }

      const appliedDocIds = []
      let failedDocId
      try {
        for (const item of ops) {
          failedDocId = item.docId
          await applyStrictOp(
            projectId,
            item.docId,
            item.version,
            item.op,
            moveId,
            origin
          )
          appliedDocIds.push(item.docId)
        }
      } catch (error) {
        try {
          await restoreAppliedOps(projectId, moveId, originals, appliedDocIds)
        } catch (restoreError) {
          logger.error(
            { err: restoreError, projectId, moveId, appliedDocIds },
            'failed to restore composer source op batch'
          )
          throw restoreError
        }

        if (error === 'Version conflict' || error?.message === 'Version conflict') {
          throw new VersionConflictError(failedDocId)
        }
        throw error
      }

      const changedDocIds = ops.map(item => item.docId)
      const versions = {}
      for (const docId of changedDocIds) {
        const doc = await DocumentManager.promises.getDoc(projectId, docId)
        versions[docId] = doc.version
      }

      return {
        ok: true,
        changedDocIds,
        versions,
      }
    }
  )
}

module.exports = {
  applySourceOps,
  VersionConflictError,
  RestoreFailedError,
  ValidationError,
}
