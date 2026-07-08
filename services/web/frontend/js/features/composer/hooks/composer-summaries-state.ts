import type { Dispatch, SetStateAction } from 'react'
import type { FetchError } from '@/infrastructure/fetch-json'
import type {
  ComposerSummaryDto,
  ComposerSummaryGenerationTarget,
  ComposerSummaryStatus,
  ComposerSummarySyncStatus,
} from '../types/composer-summary'

export interface ComposerSummaryDtoInternal extends ComposerSummaryDto {
  status?: ComposerSummaryStatus
  errorTarget?: 'summary' | 'document'
  generationTarget?: ComposerSummaryGenerationTarget
  generationId?: string
  streamingText?: string
  activityText?: string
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
    },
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
    },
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

export function getRestoredSyncStatus(
  summary: ComposerSummaryDtoInternal | undefined,
  fallback: ComposerSummarySyncStatus
) {
  return summary?._prevSyncStatus ?? summary?.syncStatus ?? fallback
}

export function createFallbackSummary(params: {
  paragraphId: string
  summary: string
  syncStatus: ComposerSummarySyncStatus
}): ComposerSummaryDtoInternal {
  return {
    paragraphId: params.paragraphId,
    summary: params.summary,
    status: 'error',
    syncStatus: params.syncStatus,
  }
}
