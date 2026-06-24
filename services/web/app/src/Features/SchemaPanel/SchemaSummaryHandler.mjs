import { callbackify } from '@overleaf/promise-utils'
import settings from '@overleaf/settings'
import { fetchJson } from '@overleaf/fetch-utils'
import OError from '@overleaf/o-error'
import ProjectEntityHandler from '../Project/ProjectEntityHandler.mjs'
import DocumentUpdaterHandler from '../DocumentUpdater/DocumentUpdaterHandler.mjs'

const PARAGRAPH_MARKER_REGEX =
  /^\s*%\s*para_start@blockid:([A-Za-z][A-Za-z0-9]*)\s*$/gm

function projectHistoryUrl(projectId, path) {
  return `${settings.apis.project_history.url}/project/${projectId}${path}`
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

function toSummaryDto(projectId, docId, summary) {
  const timestamp = new Date().toISOString()
  return {
    id: `${projectId}:${summary.paragraphId}`,
    docId,
    paragraphId: summary.paragraphId,
    from: 0,
    to: 0,
    summary: summary.summary ?? '',
    sectionTitle: summary.sectionTitle,
    sectionLevel: summary.sectionLevel,
    isVirtual: summary.isVirtual,
    insertAfter: summary.insertAfter,
    insertPosition: summary.insertPosition,
    position: summary.position,
    anchorParagraphId: summary.anchorParagraphId,
    status: summary.status ?? 'completed',
    language: summary.language ?? 'en',
    syncStatus: summary.syncStatus ?? 'empty',
    paragraphHash: summary.paragraphHash,
    lastSyncAt: summary.lastSyncAt,
    createdAt: summary.createdAt ?? timestamp,
    updatedAt: summary.updatedAt ?? timestamp,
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
    .map(summary => toSummaryDto(projectId, docId, summary))
}

async function getSummariesForProject(projectId) {
  const [paragraphDocIds, summaries] = await Promise.all([
    getParagraphDocIds(projectId),
    fetchProjectSummaries(projectId),
  ])

  return summaries
    .filter(summary => paragraphDocIds.has(summary.paragraphId))
    .map(summary =>
      toSummaryDto(projectId, paragraphDocIds.get(summary.paragraphId), summary)
    )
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
  const { summary } = await fetchJson(
    projectHistoryUrl(projectId, `/summaries/${paragraphId}`),
    {
      method: 'PUT',
      json: {
        ...data,
        user_id: data.userId,
      },
    }
  )
  return toSummaryDto(projectId, docId, summary)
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

async function deleteVirtualSummaries(projectId, docId) {
  const summaries = await getSummariesForDoc(projectId, docId)
  await Promise.all(
    summaries
      .filter(summary => summary.isVirtual)
      .map(summary => deleteSummary(projectId, docId, summary.paragraphId))
  )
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
  return await upsertSummary(projectId, docId, paragraphId, {
    ...existing,
    syncStatus,
    userId: options.userId,
    origin: options.origin,
  })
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
  deleteVirtualSummaries: callbackify(deleteVirtualSummaries),
  deleteAllSummariesForProject: callbackify(deleteAllSummariesForProject),
  updateSyncStatus: callbackify(updateSyncStatus),
  promises: {
    getSummary,
    getSummariesForDoc,
    getSummariesForProject,
    upsertSummary,
    updateSummary,
    deleteSummary,
    deleteVirtualSummaries,
    deleteAllSummariesForProject,
    updateSyncStatus,
  },
}
