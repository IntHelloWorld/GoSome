import type { Dispatch, SetStateAction } from 'react'
import type { FetchError } from '@/infrastructure/fetch-json'
import type {
  ComposerSummaryDto,
  ComposerSummarySyncStatus,
} from '../types/composer-summary'

export interface ComposerSummaryDtoInternal extends ComposerSummaryDto {
  _prevSyncStatus?: ComposerSummarySyncStatus
}

export type ComposerSummaries = Record<string, ComposerSummaryDtoInternal>

export interface ComposerSummariesState {
  summaries: ComposerSummaries
  loading: boolean
  error: FetchError | null
  abortControllers: Record<string, AbortController>
}

export type SetComposerSummariesState = Dispatch<
  SetStateAction<ComposerSummariesState>
>

export function updateSummaryEntry(
  state: ComposerSummariesState,
  summaryId: string,
  updater: (summary: ComposerSummaryDtoInternal) => ComposerSummaryDtoInternal
): ComposerSummariesState {
  const summary = state.summaries[summaryId]
  if (!summary) {
    return state
  }

  return {
    ...state,
    summaries: {
      ...state.summaries,
      [summaryId]: updater(summary),
    }
  }
}

export function removeSummaryEntry(
  state: ComposerSummariesState,
  summaryId: string
): ComposerSummariesState {
  const summaries = { ...state.summaries }
  delete summaries[summaryId]
  return { ...state, summaries }
}

export function setAbortController(
  state: ComposerSummariesState,
  summaryId: string,
  controller: AbortController
): ComposerSummariesState {
  return {
    ...state,
    abortControllers: {
      ...state.abortControllers,
      [summaryId]: controller,
    }
  }
}

export function clearAbortController(
  state: ComposerSummariesState,
  summaryId: string
): ComposerSummariesState {
  const abortControllers = { ...state.abortControllers }
  delete abortControllers[summaryId]
  return { ...state, abortControllers }
}

export function getPreviousSyncStatus(
  summary: ComposerSummaryDtoInternal | undefined,
  fallback: ComposerSummarySyncStatus
) {
  return summary?._prevSyncStatus ?? fallback
}

export function createFallbackSummary(params: {
  summaryId: string
  docId: string
  paragraphId: string
  summary: string
  language: string
  from: number
  to: number
  sectionTitle?: string
  sectionLevel?: number
  syncStatus: ComposerSummarySyncStatus
}): ComposerSummaryDtoInternal {
  return {
    id: params.summaryId,
    docId: params.docId,
    paragraphId: params.paragraphId,
    from: params.from,
    to: params.to,
    summary: params.summary,
    sectionTitle: params.sectionTitle,
    sectionLevel: params.sectionLevel,
    language: params.language,
    createdAt: new Date(),
    updatedAt: new Date(),
    status: 'error',
    syncStatus: params.syncStatus,
  }
}

export function createOptimisticEmptySummary(params: {
  summaryId: string
  docId: string
  paragraphId: string
  from: number
  to: number
  language: string
  sectionTitle?: string
  sectionLevel?: number
}): ComposerSummaryDtoInternal {
  return {
    id: params.summaryId,
    docId: params.docId,
    paragraphId: params.paragraphId,
    from: params.from,
    to: params.to,
    summary: '',
    sectionTitle: params.sectionTitle,
    sectionLevel: params.sectionLevel,
    language: params.language,
    createdAt: new Date(),
    updatedAt: new Date(),
    status: 'completed',
    syncStatus: 'empty',
  }
}
