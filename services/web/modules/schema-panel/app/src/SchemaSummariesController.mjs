import { expressify } from '@overleaf/promise-utils'
import SchemaSummaryHandler from '../../../../app/src/Features/SchemaPanel/SchemaSummaryHandler.mjs'
import SessionManager from '../../../../app/src/Features/Authentication/SessionManager.mjs'
import EditorRealTimeController from '../../../../app/src/Features/Editor/EditorRealTimeController.mjs'

function isSummaryVersionConflict(error) {
  return error?.code === 'version-conflict' || error?.statusCode === 409
}

function sendSummaryVersionConflict(res, error) {
  res.status(409).json({
    error: error.message,
    code: 'version-conflict',
  })
}

function broadcastSummaryChanged(projectId, payload = {}) {
  EditorRealTimeController.emitToRoom(projectId, 'project:summary:changed', {
    projectId,
    ...payload,
  })
}

async function getSummaries(req, res, next) {
  try {
    const { doc_id } = req.params
    const { project_id } = req.params
    const summaries = await SchemaSummaryHandler.promises.getSummariesForDoc(
      project_id,
      doc_id
    )
    res.json({ summaries })
  } catch (error) {
    next(error)
  }
}

async function getProjectSummaries(req, res, next) {
  try {
    const { project_id } = req.params
    const summaries =
      await SchemaSummaryHandler.promises.getSummariesForProject(project_id)
    res.json({ summaries })
  } catch (error) {
    next(error)
  }
}

async function updateSummary(req, res, next) {
  try {
    const { project_id, doc_id, paragraph_id } = req.params
    const userId = SessionManager.getLoggedInUserId(req.session)
    const { summary, baseSummary, syncStatus, origin, expectedVersion } =
      req.body

    console.log('[SchemaSummariesController] updateSummary:', {
      project_id,
      doc_id,
      paragraph_id,
      summaryLength: summary?.length,
    })

    const data = {
      summary: summary || '',
      baseSummary,
      syncStatus: syncStatus || (summary ? 'source_stale' : 'empty'),
      userId,
    }
    if (origin !== undefined) data.origin = origin
    if (expectedVersion !== undefined) data.expectedVersion = expectedVersion

    const result = await SchemaSummaryHandler.promises.upsertSummary(
      project_id,
      doc_id,
      paragraph_id,
      data
    )

    console.log('[SchemaSummariesController] updateSummary result:', {
      paragraphId: result.paragraphId,
      syncStatus: result.syncStatus,
      summaryVersion: result.summaryVersion,
    })

    broadcastSummaryChanged(project_id, {
      action: 'upsert',
      docId: doc_id,
      paragraphId: paragraph_id,
    })

    res.json({ summary: result })
  } catch (error) {
    if (isSummaryVersionConflict(error)) {
      return sendSummaryVersionConflict(res, error)
    }
    console.error('[SchemaSummariesController] updateSummary error:', error)
    next(error)
  }
}

async function deleteSummary(req, res, next) {
  try {
    const { project_id, doc_id, paragraph_id } = req.params
    const userId = SessionManager.getLoggedInUserId(req.session)
    const { origin } = req.body || {}
    await SchemaSummaryHandler.promises.deleteSummary(
      project_id,
      doc_id,
      paragraph_id,
      { userId, origin }
    )
    broadcastSummaryChanged(project_id, {
      action: 'delete',
      docId: doc_id,
      paragraphId: paragraph_id,
    })
    console.log('[SchemaSummariesController] deleteSummary success:', {
      project_id,
      doc_id,
      paragraph_id,
    })
    res.json({ success: true })
  } catch (error) {
    console.error('[SchemaSummariesController] deleteSummary error:', error)
    next(error)
  }
}

async function deleteProjectSummaries(req, res, next) {
  try {
    const { project_id } = req.params
    const userId = SessionManager.getLoggedInUserId(req.session)
    const result =
      await SchemaSummaryHandler.promises.deleteAllSummariesForProject(
        project_id,
        { userId }
      )
    broadcastSummaryChanged(project_id, { action: 'delete-all' })
    res.json({ success: true, deletedCount: result.deletedCount })
  } catch (error) {
    next(error)
  }
}

async function updateSyncStatus(req, res, next) {
  try {
    const { project_id, doc_id, paragraph_id } = req.params
    const userId = SessionManager.getLoggedInUserId(req.session)
    const { syncStatus, origin, expectedVersion } = req.body

    const allowedValues = ['synced', 'source_stale', 'summary_stale']
    if (!allowedValues.includes(syncStatus)) {
      return res.status(400).json({ error: 'Invalid syncStatus value' })
    }

    const result = await SchemaSummaryHandler.promises.updateSyncStatus(
      project_id,
      doc_id,
      paragraph_id,
      syncStatus,
      { userId, origin, expectedVersion }
    )

    if (!result) {
      return res.status(404).json({ error: 'Summary not found' })
    }

    broadcastSummaryChanged(project_id, {
      action: 'upsert',
      docId: doc_id,
      paragraphId: paragraph_id,
    })

    res.json({ summary: result })
  } catch (error) {
    if (isSummaryVersionConflict(error)) {
      return sendSummaryVersionConflict(res, error)
    }
    next(error)
  }
}

export default {
  getSummaries: expressify(getSummaries),
  getProjectSummaries: expressify(getProjectSummaries),
  updateSummary: expressify(updateSummary),
  updateSyncStatus: expressify(updateSyncStatus),
  deleteSummary: expressify(deleteSummary),
  deleteProjectSummaries: expressify(deleteProjectSummaries),
}
