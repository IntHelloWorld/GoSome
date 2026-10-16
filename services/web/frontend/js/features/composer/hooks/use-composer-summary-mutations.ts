import { useCallback } from 'react'
import { FetchError } from '@/infrastructure/fetch-json'
import type { ComposerSummarySyncStatus } from '../types/composer-summary'
import type { ComposerHistoryOrigin } from '../types/history-origin'
import {
  removeSummary,
  saveSummary,
  saveSummarySyncStatus,
} from './composer-summaries-client'
import {
  createFallbackSummary,
  removeSummaryEntry,
  type ComposerSummaries,
  type SetComposerSummariesState,
  updateSummaryEntry,
} from './composer-summaries-state'

interface UseComposerSummaryMutationsParams {
  projectId: string
  docId: string
  summaries: ComposerSummaries
  setState: SetComposerSummariesState
  refreshSummaries: () => Promise<void>
}

interface UpdateSummaryParams {
  summaryId: string
  summary: string
  syncStatus?: Exclude<ComposerSummarySyncStatus, 'empty'>
}

function isSummaryVersionConflict(error: unknown) {
  return (
    error instanceof FetchError &&
    error.response?.status === 409 &&
    error.data?.code === 'version-conflict'
  )
}

export function useComposerSummaryMutations({
  projectId,
  docId,
  summaries,
  setState,
  refreshSummaries,
}: UseComposerSummaryMutationsParams) {
  const regenerateSummary = useCallback(
    async (summaryId: string) => {
      const summary = summaries[summaryId]
      if (!summary) return

      setState(prev =>
        updateSummaryEntry(prev, summaryId, existing => ({
          ...existing,
          status: 'generating',
          errorTarget: undefined,
          generationTarget: 'summary',
        }))
      )

      try {
        await saveSummary(projectId, docId, summary.paragraphId, {
          summary: summary.summary,
          expectedVersion: summary.summaryVersion,
        })
        await refreshSummaries()
        setState(prev =>
          updateSummaryEntry(prev, summaryId, existing => ({
            ...existing,
            status: 'completed',
            errorTarget: undefined,
            generationTarget: undefined,
            generationId: undefined,
          }))
        )
      } catch (error) {
        console.error('Failed to regenerate summary after retries:', error)
        setState(prev => ({
          ...updateSummaryEntry(prev, summaryId, existing => ({
            ...existing,
            status: 'error',
            errorTarget: 'summary',
            generationTarget: undefined,
            generationId: undefined,
          })),
          error: error as FetchError,
        }))
      }
    },
    [docId, projectId, refreshSummaries, setState, summaries]
  )

  const deleteSummary = useCallback(
    async (
      summaryId: string,
      options: { origin?: ComposerHistoryOrigin } = {}
    ) => {
      const existingSummary = summaries[summaryId]
      if (!existingSummary) return

      setState(prev =>
        updateSummaryEntry(prev, summaryId, summary => ({
          ...summary,
          status: 'deleting',
          generationTarget: undefined,
          generationId: undefined,
        }))
      )

      try {
        await removeSummary(projectId, docId, existingSummary.paragraphId, {
          origin: options.origin,
        })
        setState(prev => removeSummaryEntry(prev, summaryId))
      } catch (error) {
        console.error('[SchemaSummaries] deleteSummary: Failed', error)
        setState(prev => ({
          ...prev,
          summaries: {
            ...prev.summaries,
            [summaryId]: existingSummary,
          },
          error: error as FetchError,
        }))
        throw error
      }
    },
    [docId, projectId, setState, summaries]
  )

  const updateSummary = useCallback(
    async ({
      summaryId,
      summary,
      syncStatus = 'source_stale',
    }: UpdateSummaryParams) => {
      const existingSummary = summaries[summaryId]
      if (!existingSummary) return

      try {
        const response = await saveSummary(
          projectId,
          docId,
          existingSummary.paragraphId,
          {
            summary,
            syncStatus,
            expectedVersion: existingSummary.summaryVersion,
          }
        )
        setState(prev => ({
          ...prev,
          summaries: {
            ...prev.summaries,
            [summaryId]: {
              ...response,
              status: 'completed',
              syncStatus,
              errorTarget: undefined,
              generationTarget: undefined,
              generationId: undefined,
            },
          },
          error: null,
        }))
      } catch (error) {
        console.error(
          '[SchemaSummaries] Failed to update summary after retries:',
          error
        )
        setState(prev => ({
          ...updateSummaryEntry(prev, summaryId, existing => ({
            ...existing,
            status: 'error',
            errorTarget: undefined,
            generationTarget: undefined,
            generationId: undefined,
          })),
          error: error as FetchError,
        }))
      }
    },
    [docId, projectId, setState, summaries]
  )

  const createSummary = useCallback(
    async (params: {
      paragraphId: string
      summary: string
      syncStatus?: Exclude<ComposerSummarySyncStatus, 'empty'>
      origin?: ComposerHistoryOrigin
    }) => {
      const summaryId = params.paragraphId

      try {
        const response = await saveSummary(
          projectId,
          docId,
          params.paragraphId,
          {
            summary: params.summary,
            syncStatus: params.syncStatus || 'source_stale',
            ...(params.origin ? { origin: params.origin } : {}),
          }
        )
        setState(prev => ({
          ...prev,
          summaries: {
            ...prev.summaries,
            [summaryId]: {
              ...response,
              status: 'completed',
              syncStatus: params.syncStatus || 'source_stale',
              generationTarget: undefined,
              generationId: undefined,
            },
          },
          error: null,
        }))
      } catch (error) {
        console.error(
          '[SchemaSummaries] Failed to create summary after retries:',
          error
        )
        setState(prev => ({
          ...prev,
          error: error as FetchError,
          summaries: {
            ...prev.summaries,
            [summaryId]: createFallbackSummary({
              paragraphId: params.paragraphId,
              summary: params.summary,
              syncStatus: params.syncStatus || 'source_stale',
            }),
          },
        }))
      }
    },
    [docId, projectId, setState]
  )

  const createEmptySummary = useCallback(
    async (params: { paragraphId: string }) => {
      const summaryId = params.paragraphId
      try {
        const response = await saveSummary(
          projectId,
          docId,
          params.paragraphId,
          {
            summary: '',
            syncStatus: 'empty',
          }
        )

        setState(prev => ({
          ...prev,
          summaries: {
            ...prev.summaries,
            [summaryId]: {
              ...response,
              status: 'completed',
              syncStatus: 'empty',
              generationTarget: undefined,
              generationId: undefined,
            },
          },
          error: null,
        }))
      } catch (error) {
        console.error(
          '[SchemaSummaries] Failed to create empty summary after retries:',
          error
        )
        setState(prev => ({
          ...prev,
          error: error as FetchError,
        }))
      }
    },
    [docId, projectId, setState]
  )

  const updateSyncStatus = useCallback(
    (paragraphId: string, status: ComposerSummarySyncStatus) => {
      setState(prev =>
        updateSummaryEntry(prev, paragraphId, existing => ({
          ...existing,
          syncStatus: status,
        }))
      )
    },
    [setState]
  )

  const setSyncStatus = useCallback(
    async (
      paragraphId: string,
      status: Exclude<ComposerSummarySyncStatus, 'empty'>,
      options: { origin?: ComposerHistoryOrigin } = {}
    ) => {
      const existingSummary = summaries[paragraphId]
      if (!existingSummary) return

      setState(prev =>
        updateSummaryEntry(prev, paragraphId, summary => ({
          ...summary,
          syncStatus: status,
        }))
      )

      try {
        const response = await saveSummarySyncStatus(
          projectId,
          docId,
          paragraphId,
          status,
          {
            origin: options.origin,
            expectedVersion: existingSummary.summaryVersion,
          }
        )
        setState(prev => ({
          ...prev,
          summaries: {
            ...prev.summaries,
            [paragraphId]: {
              ...response,
              status: 'completed',
              syncStatus: status,
              errorTarget: undefined,
              generationTarget: undefined,
              generationId: undefined,
            },
          },
        }))
        return response
      } catch (error) {
        console.error('[SchemaSummaries] setSyncStatus failed:', error)
        setState(prev =>
          updateSummaryEntry(prev, paragraphId, summary => ({
            ...summary,
            syncStatus: existingSummary.syncStatus,
          }))
        )
        if (isSummaryVersionConflict(error)) {
          throw error
        }
      }
    },
    [docId, projectId, setState, summaries]
  )

  return {
    regenerateSummary,
    deleteSummary,
    updateSummary,
    createSummary,
    createEmptySummary,
    updateSyncStatus,
    setSyncStatus,
  }
}
