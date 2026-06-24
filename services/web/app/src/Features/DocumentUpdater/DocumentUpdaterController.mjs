import logger from '@overleaf/logger'
import DocumentUpdaterHandler from './DocumentUpdaterHandler.mjs'
import ProjectLocator from '../Project/ProjectLocator.mjs'
import { replaceComposerBlockIdPlaceholders } from './ComposerBlockIdAllocator.mjs'
import { plainTextResponse } from '../../infrastructure/Response.mjs'
import { expressify } from '@overleaf/promise-utils'

function isComposerSourceOpsOrigin(origin) {
  return (
    origin &&
    typeof origin === 'object' &&
    (origin.kind === 'agent-turn' || origin.kind === 'agent-rollback')
  )
}

async function getDoc(req, res) {
  const projectId = req.params.Project_id
  const docId = req.params.Doc_id

  try {
    const { element: doc } = await ProjectLocator.promises.findElement({
      project_id: projectId,
      element_id: docId,
      type: 'doc',
    })

    const { lines } = await DocumentUpdaterHandler.promises.getDocument(
      projectId,
      docId,
      -1 // latest version only
    )

    res.setContentDisposition('attachment', { filename: doc.name })
    plainTextResponse(res, lines.join('\n'))
  } catch (err) {
    if (err.name === 'NotFoundError') {
      logger.warn(
        { err, projectId, docId },
        'entity not found when downloading doc'
      )

      return res.sendStatus(404)
    }

    logger.err(
      { err, projectId, docId },
      'error getting document for downloading'
    )

    return res.sendStatus(500)
  }
}

async function getProjectRanges(req, res) {
  const projectId = req.params.Project_id

  try {
    const docs = await DocumentUpdaterHandler.promises.getProjectRanges(projectId)
    res.json(docs)
  } catch (error) {
    logger.err({ error, projectId }, 'error getting project ranges')
    res.sendStatus(500)
  }
}

async function applyComposerSourceOps(req, res) {
  const projectId = req.params.Project_id
  const body = req.body ?? {}
  const { moveId, ops, origin } = body

  if (
    typeof moveId !== 'string' ||
    moveId.length === 0 ||
    (origin !== undefined && !isComposerSourceOpsOrigin(origin)) ||
    !Array.isArray(ops) ||
    ops.length < 1 ||
    ops.length > 2
  ) {
    return res.sendStatus(400)
  }

  try {
    const docIds = new Set()
    for (const item of ops) {
      if (
        !item?.docId ||
        docIds.has(item.docId) ||
        !Number.isInteger(item.version) ||
        item.version < 0 ||
        !Array.isArray(item.op) ||
        item.op.length === 0
      ) {
        return res.sendStatus(400)
      }
      docIds.add(item.docId)
      await ProjectLocator.promises.findElement({
        project_id: projectId,
        element_id: item.docId,
        type: 'doc',
      })
    }

    const { ops: finalOps, allocatedIds } =
      await replaceComposerBlockIdPlaceholders(projectId, ops)

    const result = await DocumentUpdaterHandler.promises.applyComposerSourceOps(
      projectId,
      {
        ...body,
        ops: finalOps,
      }
    )

    if (result?.ok === false && result.code === 'version-conflict') {
      return res.status(409).json(result)
    }
    if (result?.ok === false && result.code === 'invalid-request') {
      return res.sendStatus(400)
    }

    res.json({ ...result, allocatedIds })
  } catch (error) {
    if (error.name === 'NotFoundError') {
      return res.sendStatus(404)
    }

    logger.err({ error, projectId }, 'error applying composer source ops')
    res.sendStatus(500)
  }
}

export default {
  getDoc: expressify(getDoc),
  getProjectRanges: expressify(getProjectRanges),
  applyComposerSourceOps: expressify(applyComposerSourceOps),
}
