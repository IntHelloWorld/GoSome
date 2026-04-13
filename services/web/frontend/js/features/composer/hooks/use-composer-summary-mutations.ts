import { useCallback } from 'react'
import { FetchError } from '@/infrastructure/fetch-json'
import type { ComposerSummarySyncStatus } from '../types/composer-summary'
import {
  removeSummary,
  saveSummary,
  saveSummarySyncStatus,
} from './composer-summaries-client'
import {
  createFallbackSummary,
  createOptimisticEmptySummary,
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
  sectionTitle?: string
  sectionLevel?: number
  from?: number
  to?: number
  syncStatus?: Exclude<ComposerSummarySyncStatus, 'empty'>
}

export function useComposerSummaryMutations({
  projectId,
  docId,
  summaries,
  setState,
  refreshSummaries,
}: UseComposerSummaryMutationsParams) {
  const regenerateSummary = useCallback(async (summaryId: string) => {
    const summary = summaries[summaryId]
    if (!summary) return

    setState(prev =>
      updateSummaryEntry(prev, summaryId, existing => ({
        ...existing,
        status: 'generating',
        errorTarget: undefined,
      }))
    )

    try {
      await saveSummary(projectId, docId, summary.paragraphId, {
        summary: summary.summary,
        sectionTitle: summary.sectionTitle,
        sectionLevel: summary.sectionLevel,
        language: summary.language,
        from: summary.from,
        to: summary.to,
      })
      await refreshSummaries()
    } catch (error) {
      console.error('Failed to regenerate summary after retries:', error)
      setState(prev => ({
        ...updateSummaryEntry(prev, summaryId, existing => ({
          ...existing,
          status: 'error',
          updatedAt: new Date(),
          errorTarget: 'summary',
        })),
        error: error as FetchError
      }))
    }
  }, [docId, projectId, refreshSummaries, setState, summaries])

  const deleteSummary = useCallback(async (summaryId: string) => {
    const existingSummary = summaries[summaryId]
    if (!existingSummary) return

    setState(prev =>
      updateSummaryEntry(prev, summaryId, summary => ({
        ...summary,
        status: 'deleting',
      }))
    )

    try {
      await removeSummary(projectId, docId, existingSummary.paragraphId)
      setState(prev => removeSummaryEntry(prev, summaryId))
    } catch (error) {
      console.error('[SchemaSummaries] deleteSummary: Failed', error)
      setState(prev => ({
        ...prev,
        summaries: {
          ...prev.summaries,
          [summaryId]: existingSummary,
        },
        error: error as FetchError
      }))
    }
  }, [docId, projectId, setState, summaries])

  const updateSummary = useCallback(async ({
    summaryId,
    summary,
    sectionTitle,
    sectionLevel,
    from,
    to,
    syncStatus = 'summary_unsynced',
  }: UpdateSummaryParams) => {
    const existingSummary = summaries[summaryId]
    if (!existingSummary) return

    try {
      const response = await saveSummary(projectId, docId, existingSummary.paragraphId, {
        summary,
        sectionTitle,
        sectionLevel,
        language: existingSummary.language,
        from: from ?? existingSummary.from,
        to: to ?? existingSummary.to,
        syncStatus,
      })
      setState(prev => ({
        ...prev,
        summaries: {
          ...prev.summaries,
          [summaryId]: {
            ...response,
            status: 'completed',
            syncStatus,
            errorTarget: undefined,
          }
        },
        error: null
      }))
    } catch (error) {
      console.error('[SchemaSummaries] Failed to update summary after retries:', error)
      setState(prev => ({
        ...updateSummaryEntry(prev, summaryId, existing => ({
          ...existing,
          status: 'error',
          updatedAt: new Date(),
          errorTarget: undefined,
        })),
        error: error as FetchError
      }))
    }
  }, [docId, projectId, setState, summaries])

  const createSummary = useCallback(async (params: {
    paragraphId: string
    summary: string
    sectionTitle?: string
    sectionLevel?: number
    from: number
    to: number
    language?: string
    syncStatus?: Exclude<ComposerSummarySyncStatus, 'empty'>
  }) => {
    const summaryId = params.paragraphId

    try {
      const response = await saveSummary(projectId, docId, params.paragraphId, {
        summary: params.summary,
        sectionTitle: params.sectionTitle,
        sectionLevel: params.sectionLevel,
        language: params.language || 'en',
        from: params.from,
        to: params.to,
        syncStatus: params.syncStatus || 'summary_unsynced',
      })
      setState(prev => ({
        ...prev,
        summaries: {
          ...prev.summaries,
          [summaryId]: {
            ...response,
            status: 'completed',
            syncStatus: params.syncStatus || 'summary_unsynced',
          },
        },
        error: null
      }))
    } catch (error) {
      console.error('[SchemaSummaries] Failed to create summary after retries:', error)
      setState(prev => ({
        ...prev,
        error: error as FetchError,
        summaries: {
          ...prev.summaries,
          [summaryId]: createFallbackSummary({
            summaryId,
            docId,
            paragraphId: params.paragraphId,
            summary: params.summary,
            language: params.language || 'en',
            from: params.from,
            to: params.to,
            sectionTitle: params.sectionTitle,
            sectionLevel: params.sectionLevel,
            syncStatus: params.syncStatus || 'summary_unsynced',
          })
        }
      }))
    }
  }, [docId, projectId, setState])

  const createEmptySummary = useCallback(async (params: {
    paragraphId: string
    sectionTitle?: string
    sectionLevel?: number
    from: number
    to: number
    language?: string
  }) => {
    const summaryId = params.paragraphId
    const optimisticSummary = createOptimisticEmptySummary({
      summaryId,
      docId,
      paragraphId: params.paragraphId,
      from: params.from,
      to: params.to,
      language: params.language || 'en',
      sectionTitle: params.sectionTitle,
      sectionLevel: params.sectionLevel,
    })

    setState(prev => ({
      ...prev,
      summaries: {
        ...prev.summaries,
        [summaryId]: prev.summaries[summaryId] ?? optimisticSummary,
      },
      error: null,
    }))

    try {
      const response = await saveSummary(projectId, docId, params.paragraphId, {
        summary: '',
        sectionTitle: params.sectionTitle,
        sectionLevel: params.sectionLevel,
        language: params.language || 'en',
        from: params.from,
        to: params.to,
        syncStatus: 'empty',
      })

      setState(prev => ({
        ...prev,
        summaries: {
          ...prev.summaries,
          [summaryId]: {
            ...prev.summaries[summaryId],
            ...response,
            status: 'completed',
            syncStatus: 'empty',
          },
        },
        error: null,
      }))
    } catch (error) {
      console.error('[SchemaSummaries] Failed to create empty summary after retries:', error)
      setState(prev => ({
        ...prev,
        error: error as FetchError,
      }))
    }
  }, [docId, projectId, setState])

  const updateSyncStatus = useCallback((
    paragraphId: string,
    status: ComposerSummarySyncStatus
  ) => {
    setState(prev =>
      updateSummaryEntry(prev, paragraphId, existing => ({
        ...existing,
        syncStatus: status,
        updatedAt: new Date(),
      }))
    )
  }, [setState])

  const updateParagraphHash = useCallback((paragraphId: string, hash: string) => {
    setState(prev =>
      updateSummaryEntry(prev, paragraphId, existing =>
        existing.paragraphHash === hash
          ? existing
          : {
              ...existing,
              paragraphHash: hash,
            }
      )
    )
  }, [setState])

  const setSyncStatus = useCallback(async (
    paragraphId: string,
    status: Exclude<ComposerSummarySyncStatus, 'empty'>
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
      await saveSummarySyncStatus(projectId, docId, paragraphId, status)
    } catch (error) {
      console.error('[SchemaSummaries] setSyncStatus failed:', error)
      setState(prev =>
        updateSummaryEntry(prev, paragraphId, summary => ({
          ...summary,
          syncStatus: existingSummary.syncStatus,
        }))
      )
    }
  }, [docId, projectId, setState, summaries])

  return {
    regenerateSummary,
    deleteSummary,
    updateSummary,
    createSummary,
    createEmptySummary,
    updateSyncStatus,
    updateParagraphHash,
    setSyncStatus,
  }
}
