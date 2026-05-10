import { useState, useCallback, useEffect } from 'react'
import { useProjectContext } from '@/shared/context/project-context'
import { FetchError } from '@/infrastructure/fetch-json'
import type {
  ComposerSummaryDto,
  ComposerSummarySyncStatus,
} from '../types/composer-summary'
import { fetchSummaries } from './composer-summaries-client'
import {
  type ComposerSummaries,
  type ComposerSummariesState,
} from './composer-summaries-state'
import { useComposerSummaryGeneration } from './use-composer-summary-generation'
import { useComposerSummaryMutations } from './use-composer-summary-mutations'
import {
  COMPOSER_SUMMARY_DELETED_EVENT,
  isComposerSummaryDeletedEvent,
} from '../utils/composer-summary-events'

export interface ComposerSummariesActions {
  generateSummary: (params: {
    paragraphId: string
    text: string
    language: string
    sectionTitle?: string
    currentSummaryText?: string
    force?: boolean
  }) => Promise<void>
  regenerateSummary: (summaryId: string) => Promise<void>
  deleteSummary: (summaryId: string) => Promise<void>
  updateSummary: (params: {
    summaryId: string
    summary: string
    sectionTitle?: string
    sectionLevel?: number
    from?: number
    to?: number
    syncStatus?: Exclude<ComposerSummarySyncStatus, 'empty'>
  }) => Promise<void>
  createSummary: (params: { paragraphId: string; summary: string; sectionTitle?: string; sectionLevel?: number; from: number; to: number; syncStatus?: Exclude<ComposerSummarySyncStatus, 'empty'> }) => Promise<void>
  createEmptySummary: (params: { paragraphId: string; sectionTitle?: string; sectionLevel?: number; from: number; to: number; language?: string }) => Promise<void>
  generateDocument: (paragraphId: string, summary: string, onChunk?: (chunk: string, isFirstChunk: boolean) => void) => Promise<string | undefined>
  updateSyncStatus: (
    paragraphId: string,
    status: ComposerSummarySyncStatus
  ) => void
  updateParagraphHash: (paragraphId: string, hash: string) => void
  retry: (paragraphId: string, text: string, currentSummaryText?: string, force?: boolean, onChunk?: (chunk: string, isFirstChunk: boolean) => void) => Promise<void>
  cancelGeneration: (paragraphId: string) => void
  setSyncStatus: (paragraphId: string, status: Exclude<ComposerSummarySyncStatus, 'empty'>) => Promise<void>
  upsertLocalSummary: (
    summaryId: string,
    summary: ComposerSummaryDto,
    syncStatus?: Exclude<ComposerSummarySyncStatus, 'empty'>
  ) => void
  refreshSummaries: () => Promise<void>
}

export function useComposerSummaries(docId: string | null) {
  const { projectId } = useProjectContext()
  const [state, setState] = useState<ComposerSummariesState>({
    summaries: {},
    loading: false,
    error: null,
    abortControllers: {},
  })

  const getSummariesForDoc = useCallback(async () => {
    if (!docId) {
      setState(prev => ({
        ...prev,
        summaries: {},
        loading: false,
        error: null,
      }))
      return
    }

    setState(prev => ({ ...prev, loading: true, error: null }))
    try {
      const summariesMap: ComposerSummaries = {}
      for (const summary of await fetchSummaries(projectId, docId)) {
        summariesMap[summary.paragraphId] = summary
      }
      setState(prev => {
        const merged: ComposerSummaries = {}
        for (const [id, backendSummary] of Object.entries(summariesMap)) {
          const existing = prev.summaries[id]
          merged[id] = existing
            ? {
                ...backendSummary,
                paragraphHash:
                  existing.paragraphHash ?? backendSummary.paragraphHash,
              }
            : backendSummary
        }
        return {
          ...prev,
          summaries: merged,
          loading: false,
          error: null
        }
      })
    } catch (error) {
      console.error('Failed to get summaries after retries:', error)
      setState(prev => ({
        ...prev,
        loading: false,
        error: error as FetchError
      }))
    }
  }, [projectId, docId])

  useEffect(() => {
    getSummariesForDoc()
  }, [getSummariesForDoc])

  useEffect(() => {
    const handleSummaryDeleted = (event: Event) => {
      if (!docId || !isComposerSummaryDeletedEvent(event)) {
        return
      }

      const {
        projectId: eventProjectId,
        docId: eventDocId,
        paragraphId,
      } = event.detail
      if (eventProjectId !== projectId || eventDocId !== docId) {
        return
      }

      setState(prev => {
        if (!prev.summaries[paragraphId]) {
          return prev
        }

        const summaries = { ...prev.summaries }
        delete summaries[paragraphId]
        return {
          ...prev,
          summaries,
        }
      })
    }

    window.addEventListener(
      COMPOSER_SUMMARY_DELETED_EVENT,
      handleSummaryDeleted
    )

    return () => {
      window.removeEventListener(
        COMPOSER_SUMMARY_DELETED_EVENT,
        handleSummaryDeleted
      )
    }
  }, [docId, projectId])

  const activeDocId = docId ?? ''

  const upsertLocalSummary = useCallback(
    (
      summaryId: string,
      summary: ComposerSummaryDto,
      syncStatus?: Exclude<ComposerSummarySyncStatus, 'empty'>
    ) => {
      setState(prev => ({
        ...prev,
        summaries: {
          ...prev.summaries,
          [summaryId]: {
            ...summary,
            status: 'completed',
            syncStatus: syncStatus ?? summary.syncStatus,
            errorTarget: undefined,
          },
        },
        error: null,
      }))
    },
    []
  )

  const {
    generateSummary,
    generateDocument,
    retry,
    cancelGeneration,
  } = useComposerSummaryGeneration({
    projectId,
    docId: activeDocId,
    summaries: state.summaries,
    setState,
    refreshSummaries: getSummariesForDoc,
  })
  const {
    regenerateSummary,
    deleteSummary,
    updateSummary,
    createSummary,
    createEmptySummary,
    updateSyncStatus,
    updateParagraphHash,
    setSyncStatus,
  } = useComposerSummaryMutations({
    projectId,
    docId: activeDocId,
    summaries: state.summaries,
    setState,
    refreshSummaries: getSummariesForDoc,
  })

  const actions: ComposerSummariesActions = {
    generateSummary,
    regenerateSummary,
    deleteSummary,
    updateSummary,
    createSummary,
    createEmptySummary,
    generateDocument,
    updateSyncStatus,
    updateParagraphHash,
    retry,
    cancelGeneration,
    setSyncStatus,
    upsertLocalSummary,
    refreshSummaries: getSummariesForDoc,
  }

  return {
    docId: activeDocId,
    summaries: state.summaries,
    loading: state.loading,
    error: state.error,
    actions,
  }
}
