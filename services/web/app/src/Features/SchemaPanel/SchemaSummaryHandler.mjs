import { callbackify } from '@overleaf/promise-utils'
import settings from '@overleaf/settings'
import { fetchJson, RequestFailedError } from '@overleaf/fetch-utils'
import OError from '@overleaf/o-error'
import ProjectEntityHandler from '../Project/ProjectEntityHandler.mjs'
import DocumentUpdaterHandler from '../DocumentUpdater/DocumentUpdaterHandler.mjs'

const PARAGRAPH_MARKER_REGEX =
  /^\s*%\s*para_start@blockid:([A-Za-z][A-Za-z0-9]*)\s*$/gm

function projectHistoryUrl(projectId, path) {
  return `${settings.apis.project_history.url}/project/${projectId}${path}`
}

function isProjectHistoryVersionConflict(error) {
  return error instanceof RequestFailedError && error.response?.status === 409
}

function isSummaryVersionConflict(error) {
  return (
    isProjectHistoryVersionConflict(error) ||
    error?.code === 'version-conflict' ||
    error?.statusCode === 409
  )
}

function toSummaryVersionConflictError(error) {
  const conflict = new Error(
    'The Composer summary context changed while Agent was preparing this edit. Another user may be editing this project. Please refresh the Agent context and try again.'
  )
  conflict.code = 'version-conflict'
  conflict.statusCode = 409
  conflict.cause = error
  return conflict
}

function isCompletedSyncStatusUpdate(existing, latest, syncStatus) {
  return (
    latest &&
    latest.summary === existing.summary &&
    latest.syncStatus === syncStatus
  )
}

function getParagraphIdsFromLines(lines) {
  const content = lines.join('\n')
  return new Set(
    Array.from(content.matchAll(PARAGRAPH_MARKER_REGEX), match => match[1])
  )
}

async function getParagraphIdsForDoc(projectId, docId) {
  await DocumentUpdaterHandler.promises.flushDocToMongo(projectId, docId)
  const { lines } = await ProjectEntityHandler.promises.getDoc(projectId, docId)
  return getParagraphIdsFromLines(lines)
}

async function getParagraphDocIds(projectId) {
  await DocumentUpdaterHandler.promises.flushProjectToMongo(projectId)
  const docsByPath = await ProjectEntityHandler.promises.getAllDocs(projectId)
  const paragraphDocIds = new Map()

  for (const doc of Object.values(docsByPath)) {
    const docId = doc._id.toString()
    for (const paragraphId of getParagraphIdsFromLines(doc.lines)) {
      if (paragraphDocIds.has(paragraphId)) {
        throw new OError('duplicate summary paragraph marker in project', {
          projectId,
          paragraphId,
          docId,
          existingDocId: paragraphDocIds.get(paragraphId),
        })
      }

      paragraphDocIds.set(paragraphId, docId)
    }
  }

  return paragraphDocIds
}

function toSummaryDto(summary) {
  return {
    paragraphId: summary.paragraphId,
    summary: summary.summary ?? '',
    syncStatus: summary.syncStatus ?? 'empty',
    summaryVersion: summary.summaryVersion,
  }
}

async function fetchProjectSummaries(projectId) {
  const { summaries } = await fetchJson(projectHistoryUrl(projectId, '/summaries'))
  return summaries
}

async function getSummary(projectId, docId, paragraphId) {
  const summaries = await getSummariesForDoc(projectId, docId)
  return summaries.find(summary => summary.paragraphId === paragraphId) ?? null
}

async function getSummariesForDoc(projectId, docId) {
  const [paragraphIds, summaries] = await Promise.all([
    getParagraphIdsForDoc(projectId, docId),
    fetchProjectSummaries(projectId),
  ])
  return summaries
    .filter(summary => paragraphIds.has(summary.paragraphId))
    .map(summary => toSummaryDto(summary))
}

async function getSummariesForProject(projectId) {
  const [paragraphDocIds, summaries] = await Promise.all([
    getParagraphDocIds(projectId),
    fetchProjectSummaries(projectId),
  ])

  return summaries
    .filter(summary => paragraphDocIds.has(summary.paragraphId))
    .map(summary => toSummaryDto(summary))
}

async function assertParagraphExists(projectId, docId, paragraphId) {
  const paragraphIds = await getParagraphIdsForDoc(projectId, docId)
  if (!paragraphIds.has(paragraphId)) {
    throw new OError('summary paragraph not found in document', {
      projectId,
      docId,
      paragraphId,
    })
  }
}

async function upsertSummary(projectId, docId, paragraphId, data) {
  await assertParagraphExists(projectId, docId, paragraphId)
  const {
    summary: inputSummary,
    syncStatus,
    expectedVersion,
    baseSummary,
    userId,
    origin,
  } = data
  let savedSummary
  try {
    const result = await fetchJson(
      projectHistoryUrl(projectId, `/summaries/${paragraphId}`),
      {
        method: 'PUT',
        json: {
          summary: inputSummary ?? '',
          baseSummary,
          syncStatus,
          expectedVersion,
          origin,
          user_id: userId,
        },
      }
    )
    savedSummary = result.summary
  } catch (error) {
    if (isProjectHistoryVersionConflict(error)) {
      throw toSummaryVersionConflictError(error)
    }
    throw error
  }
  return toSummaryDto(savedSummary)
}

async function updateSummary(projectId, docId, paragraphId, summary) {
  return upsertSummary(projectId, docId, paragraphId, { summary })
}

async function deleteSummary(projectId, docId, paragraphId, options = {}) {
  await fetchJson(projectHistoryUrl(projectId, `/summaries/${paragraphId}`), {
    method: 'DELETE',
    json: {
      user_id: options.userId,
      origin: options.origin,
    },
  })
}

async function updateSyncStatus(
  projectId,
  docId,
  paragraphId,
  syncStatus,
  options = {}
) {
  const existing = await getSummary(projectId, docId, paragraphId)
  if (!existing) {
    return null
  }
  try {
    return await upsertSummary(projectId, docId, paragraphId, {
      summary: existing.summary ?? '',
      syncStatus,
      userId: options.userId,
      origin: options.origin,
      expectedVersion: options.expectedVersion ?? existing.summaryVersion,
    })
  } catch (error) {
    if (!isSummaryVersionConflict(error)) {
      throw error
    }

    const latest = await getSummary(projectId, docId, paragraphId)
    if (isCompletedSyncStatusUpdate(existing, latest, syncStatus)) {
      return latest
    }

    throw error
  }
}

async function deleteAllSummariesForProject(projectId, options = {}) {
  const summaries = await fetchProjectSummaries(projectId)
  await Promise.all(
    summaries.map(summary =>
      fetchJson(projectHistoryUrl(projectId, `/summaries/${summary.paragraphId}`), {
        method: 'DELETE',
        json: {
          user_id: options.userId,
          origin: options.origin,
        },
      })
    )
  )
  return { deletedCount: summaries.length }
}

export default {
  getSummary: callbackify(getSummary),
  getSummariesForDoc: callbackify(getSummariesForDoc),
  getSummariesForProject: callbackify(getSummariesForProject),
  upsertSummary: callbackify(upsertSummary),
  updateSummary: callbackify(updateSummary),
  deleteSummary: callbackify(deleteSummary),
  deleteAllSummariesForProject: callbackify(deleteAllSummariesForProject),
  updateSyncStatus: callbackify(updateSyncStatus),
  promises: {
    getSummary,
    getSummariesForDoc,
    getSummariesForProject,
    upsertSummary,
    updateSummary,
    deleteSummary,
    deleteAllSummariesForProject,
    updateSyncStatus,
  },
}
