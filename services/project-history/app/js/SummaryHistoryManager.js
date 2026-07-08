import OError from '@overleaf/o-error'
import Settings from '@overleaf/settings'
import Core from 'overleaf-editor-core'
import * as HistoryStoreManager from './HistoryStoreManager.js'
import * as LockManager from './LockManager.js'
import * as UpdatesProcessor from './UpdatesProcessor.js'
import * as WebApiManager from './WebApiManager.js'
import { mergeSummaryDraftWithLatest } from './SummaryMerge.js'

const keys = Settings.redis.lock.key_schema

class SummaryVersionConflictError extends Error {
  constructor(expectedVersion, actualVersion) {
    super('summary version conflict')
    this.name = 'SummaryVersionConflictError'
    this.expectedVersion = expectedVersion
    this.actualVersion = actualVersion
  }
}

function normalizeSummary(summary, existingSummary) {
  const paragraphId = summary.paragraphId
  if (!paragraphId) {
    throw new OError('summary paragraphId is required')
  }

  return {
    paragraphId,
    summary: summary.summary ?? '',
    syncStatus:
      summary.syncStatus ??
      (summary.summary?.trim() ? 'source_stale' : 'empty'),
    summaryVersion: (existingSummary?.summaryVersion ?? 0) + 1,
  }
}

function pruneUndefinedFields(value) {
  return Object.fromEntries(
    Object.entries(value).filter(([, fieldValue]) => fieldValue !== undefined)
  )
}

function buildChange({ operation, origin, userId }) {
  const rawChange = {
    operations: [{ summaryOperation: operation }],
    timestamp: new Date().toISOString(),
    authors: [],
    v2Authors: userId ? [userId] : [],
  }
  if (origin) {
    rawChange.origin = origin
  }
  return Core.Change.fromRaw(rawChange).toRaw()
}

function applySummaryOperation(summaries, operation) {
  if (operation.action === 'delete') {
    delete summaries[operation.paragraphId]
    return
  }
  if (operation.action === 'upsert') {
    const { action, ...summary } = operation
    summaries[summary.paragraphId] = summary
    return
  }
  throw new OError('unsupported summary operation', {
    action: operation.action,
    paragraphId: operation.paragraphId,
  })
}

async function readLatestSummaryState(projectId) {
  const historyId = await WebApiManager.promises.getHistoryId(projectId)
  const data = await HistoryStoreManager.promises.getMostRecentChunk(
    projectId,
    historyId
  )

  if (data == null || data.chunk == null) {
    throw new OError('undefined chunk')
  }

  const rawSnapshotSummaries = data.chunk.history?.snapshot?.summaries ?? {}
  const summaries = Object.fromEntries(
    Object.entries(rawSnapshotSummaries).map(([paragraphId, summary]) => [
      paragraphId,
      { ...summary },
    ])
  )
  const changes = data.chunk.history?.changes ?? []

  for (const change of changes) {
    for (const operation of change.operations ?? []) {
      if (operation.summaryOperation) {
        applySummaryOperation(summaries, operation.summaryOperation)
      }
    }
  }

  return {
    summaries,
    version: data.chunk.startVersion + changes.length,
    historyId,
  }
}

async function getLatestSummaryState(projectId) {
  await UpdatesProcessor.promises.processUpdatesForProject(projectId)
  return await readLatestSummaryState(projectId)
}

async function queueSummaryChange(projectId, buildOperation, options = {}) {
  await UpdatesProcessor.promises.processUpdatesForProject(projectId)

  return await LockManager.promises.runWithLock(
    keys.projectHistoryLock({ project_id: projectId }),
    async () => {
      const { summaries, version, historyId } =
        await readLatestSummaryState(projectId)
      const operation =
        typeof buildOperation === 'function'
          ? buildOperation(summaries)
          : buildOperation
      const change = buildChange({
        operation,
        origin: options.origin,
        userId: options.userId,
      })

      await HistoryStoreManager.promises.sendChanges(
        projectId,
        historyId,
        [change],
        version
      )

      applySummaryOperation(summaries, operation)
      return summaries[operation.paragraphId] ?? null
    }
  )
}

function buildUpsertSummaryOperation(summary, summaries) {
  const existingSummary = summaries[summary.paragraphId]
  return {
    action: 'upsert',
    ...pruneUndefinedFields(normalizeSummary(summary, existingSummary)),
  }
}

function buildDeleteSummaryOperation(paragraphId) {
  return {
    action: 'delete',
    paragraphId,
  }
}

async function getSummaries(projectId) {
  const { summaries } = await getLatestSummaryState(projectId)
  return Object.values(summaries)
}

async function getSummary(projectId, paragraphId) {
  const summaries = await getSummaries(projectId)
  return summaries.find(summary => summary.paragraphId === paragraphId) ?? null
}

async function upsertSummary(projectId, summary, options = {}) {
  return await queueSummaryChange(
    projectId,
    summaries => {
      const existingSummary = summaries[summary.paragraphId]
      if (
        existingSummary
          ? options.expectedVersion !== existingSummary.summaryVersion
          : options.expectedVersion !== undefined
      ) {
        if (typeof summary.baseSummary === 'string') {
          return buildUpsertSummaryOperation(
            {
              ...summary,
              summary: mergeSummaryDraftWithLatest(
                summary.baseSummary,
                summary.summary ?? '',
                existingSummary?.summary ?? ''
              ),
            },
            summaries
          )
        }

        throw new SummaryVersionConflictError(
          options.expectedVersion,
          existingSummary?.summaryVersion
        )
      }
      return buildUpsertSummaryOperation(summary, summaries)
    },
    options
  )
}

async function deleteSummary(projectId, paragraphId, options = {}) {
  if (!paragraphId) {
    throw new OError('summary paragraphId is required')
  }
  await queueSummaryChange(
    projectId,
    buildDeleteSummaryOperation(paragraphId),
    options
  )
}

export {
  SummaryVersionConflictError,
  getSummaries,
  getSummary,
  upsertSummary,
  deleteSummary,
  queueSummaryChange,
}
