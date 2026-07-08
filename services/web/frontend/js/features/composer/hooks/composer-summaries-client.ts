import {
  deleteJSON,
  getJSON,
  putJSON,
} from '@/infrastructure/fetch-json'
import type {
  ComposerSummaryDto,
  ComposerSummarySyncStatus,
} from '../types/composer-summary'
import type { ComposerHistoryOrigin } from '../types/history-origin'

interface SummaryUpsertBody {
  summary: string
  baseSummary?: string
  syncStatus?: ComposerSummarySyncStatus
  expectedVersion?: number
  origin?: ComposerHistoryOrigin
}

async function withRetry<T>(
  fn: () => Promise<T>,
  maxRetries = 3,
  initialDelay = 1000
): Promise<T> {
  let lastError: Error

  for (let i = 0; i < maxRetries; i++) {
    try {
      return await fn()
    } catch (error) {
      lastError = error as Error
      if (i < maxRetries - 1) {
        const delay = initialDelay * Math.pow(2, i)
        console.error(
          `Request failed, retrying in ${delay}ms... (attempt ${i + 1}/${maxRetries})`,
          error
        )
        await new Promise(resolve => setTimeout(resolve, delay))
      }
    }
  }

  throw lastError!
}

export async function fetchSummaries(
  projectId: string,
  docId: string,
  signal?: AbortSignal
): Promise<ComposerSummaryDto[]> {
  const response = await withRetry(() =>
    getJSON<{ summaries: ComposerSummaryDto[] }>(
      `/project/${projectId}/docs/${docId}/summaries`,
      { signal }
    )
  )

  return response.summaries
}

export async function saveSummary(
  projectId: string,
  docId: string,
  paragraphId: string,
  body: SummaryUpsertBody
): Promise<ComposerSummaryDto> {
  const response = await withRetry(() =>
    putJSON<{ summary: ComposerSummaryDto }>(
      `/project/${projectId}/docs/${docId}/summaries/${paragraphId}`,
      { body }
    )
  )

  return response.summary
}

export async function removeSummary(
  projectId: string,
  docId: string,
  paragraphId: string,
  options: { origin?: ComposerHistoryOrigin } = {}
) {
  await withRetry(() =>
    deleteJSON(`/project/${projectId}/docs/${docId}/summaries/${paragraphId}`, {
      body: {
        ...(options.origin ? { origin: options.origin } : {}),
      },
    })
  )
}

export async function saveSummarySyncStatus(
  projectId: string,
  docId: string,
  paragraphId: string,
  syncStatus: Exclude<ComposerSummarySyncStatus, 'empty'>,
  options: { origin?: ComposerHistoryOrigin; expectedVersion?: number } = {}
) {
  const response = await withRetry(() =>
    putJSON<{ summary: ComposerSummaryDto }>(
      `/project/${projectId}/docs/${docId}/summaries/${paragraphId}/sync-status`,
      {
        body: {
          syncStatus,
          ...(options.expectedVersion !== undefined
            ? { expectedVersion: options.expectedVersion }
            : {}),
          ...(options.origin ? { origin: options.origin } : {}),
        },
      }
    )
  )
  return response.summary
}
