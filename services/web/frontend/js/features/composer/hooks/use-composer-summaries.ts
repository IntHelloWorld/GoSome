import {
  useState,
  useCallback,
  useEffect,
  useRef,
  type MutableRefObject,
} from 'react'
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
import type { ComposerSummaryAgentGenerator } from './use-composer-summary-generation'
import { useComposerSummaryMutations } from './use-composer-summary-mutations'
import {
  COMPOSER_SUMMARY_DELETED_EVENT,
  COMPOSER_SUMMARIES_REFRESH_EVENT,
  isComposerSummariesRefreshEvent,
  isComposerSummaryDeletedEvent,
} from '../utils/composer-summary-events'
import type { ComposerHistoryOrigin } from '../types/history-origin'
import type { AgentLanguage } from '@/features/agent/settings/agent-settings'

export interface ComposerSummariesActions {
  generateSummary: (params: {
    paragraphId: string
    text: string
    language: AgentLanguage
    sectionTitle?: string
    currentSummaryText?: string
    force?: boolean
  }) => Promise<void>
  regenerateSummary: (summaryId: string) => Promise<void>
  deleteSummary: (
    summaryId: string,
    options?: { origin?: ComposerHistoryOrigin }
  ) => Promise<void>
  updateSummary: (params: {
    summaryId: string
    summary: string
    syncStatus?: Exclude<ComposerSummarySyncStatus, 'empty'>
  }) => Promise<void>
  createSummary: (params: {
    paragraphId: string
    summary: string
    syncStatus?: Exclude<ComposerSummarySyncStatus, 'empty'>
    origin?: ComposerHistoryOrigin
  }) => Promise<void>
  createEmptySummary: (params: { paragraphId: string }) => Promise<void>
  generateDocument: (
    paragraphId: string,
    summary: string,
    language: AgentLanguage,
    onChunk?: (chunk: string, isFirstChunk: boolean) => void,
    sectionTitle?: string
  ) => Promise<string | undefined>
  updateSyncStatus: (
    paragraphId: string,
    status: ComposerSummarySyncStatus
  ) => void
  retry: (
    paragraphId: string,
    text: string,
    summaryLanguage: AgentLanguage,
    bodyLanguage: AgentLanguage,
    currentSummaryText?: string,
    force?: boolean,
    onChunk?: (chunk: string, isFirstChunk: boolean) => void,
    sectionTitle?: string
  ) => Promise<void>
  cancelGeneration: (paragraphId: string) => void
  setSyncStatus: (
    paragraphId: string,
    status: Exclude<ComposerSummarySyncStatus, 'empty'>,
    options?: { origin?: ComposerHistoryOrigin }
  ) => Promise<ComposerSummaryDto | undefined>
  upsertLocalSummary: (
    summaryId: string,
    summary: ComposerSummaryDto,
    syncStatus?: Exclude<ComposerSummarySyncStatus, 'empty'>
  ) => void
  refreshSummaries: () => Promise<void>
}

export function useComposerSummaries(
  docId: string | null,
  agentGeneratorRef: MutableRefObject<ComposerSummaryAgentGenerator | null>
) {
  const { projectId } = useProjectContext()
  const latestFetchRequestIdRef = useRef(0)
  const summariesRequestAbortControllerRef = useRef<AbortController | null>(
    null
  )
  const [state, setState] = useState<ComposerSummariesState>({
    summaries: {},
    loading: false,
    error: null,
    abortControllers: {},
  })

  const getSummariesForDoc = useCallback(
    async (options: { reset?: boolean } = {}) => {
      const requestId = latestFetchRequestIdRef.current + 1
      latestFetchRequestIdRef.current = requestId
      summariesRequestAbortControllerRef.current?.abort()
      summariesRequestAbortControllerRef.current = null

      if (!docId) {
        setState(prev => ({
          ...prev,
          summaries: {},
          loading: false,
          error: null,
        }))
        return
      }

      const abortController = new AbortController()
      summariesRequestAbortControllerRef.current = abortController

      setState(prev => ({
        ...prev,
        summaries: options.reset ? {} : prev.summaries,
        loading: true,
        error: null,
      }))
      try {
        const summariesMap: ComposerSummaries = {}
        for (const summary of await fetchSummaries(
          projectId,
          docId,
          abortController.signal
        )) {
          summariesMap[summary.paragraphId] = summary
        }
        if (summariesRequestAbortControllerRef.current === abortController) {
          summariesRequestAbortControllerRef.current = null
        }
        if (requestId !== latestFetchRequestIdRef.current) {
          return
        }
        setState(prev => {
          const merged: ComposerSummaries = {}
          for (const [id, backendSummary] of Object.entries(summariesMap)) {
            const existing = prev.summaries[id]
            const shouldPreserveRuntime =
              existing?.status === 'error' ||
              (existing?.status === 'generating' &&
                Boolean(prev.abortControllers[id]))

            merged[id] = shouldPreserveRuntime
              ? {
                  ...backendSummary,
                  status: existing.status,
                  errorTarget: existing.errorTarget,
                  generationTarget: existing.generationTarget,
                  generationId: existing.generationId,
                  streamingText: existing.streamingText,
                  activityText: existing.activityText,
                  _prevSyncStatus: existing._prevSyncStatus,
                }
              : backendSummary
          }
          return {
            ...prev,
            summaries: merged,
            loading: false,
            error: null,
          }
        })
      } catch (error) {
        if (summariesRequestAbortControllerRef.current === abortController) {
          summariesRequestAbortControllerRef.current = null
        }
        console.error('Failed to get summaries after retries:', error)
        if (requestId !== latestFetchRequestIdRef.current) {
          return
        }
        setState(prev => ({
          ...prev,
          loading: false,
          error: error as FetchError,
        }))
      }
    },
    [projectId, docId]
  )

  useEffect(() => {
    getSummariesForDoc()
  }, [getSummariesForDoc])

  useEffect(() => {
    return () => {
      summariesRequestAbortControllerRef.current?.abort()
      summariesRequestAbortControllerRef.current = null
    }
  }, [])

  useEffect(() => {
    const handleSummariesRefresh = (event: Event) => {
      if (!isComposerSummariesRefreshEvent(event)) {
        return
      }

      if (event.detail.projectId !== projectId) {
        return
      }

      if (event.detail.resetComposerState) {
        latestFetchRequestIdRef.current += 1
        summariesRequestAbortControllerRef.current?.abort()
        summariesRequestAbortControllerRef.current = null
        setState(prev => ({
          ...prev,
          summaries: {},
          loading: false,
          error: null,
        }))
        return
      }

      void getSummariesForDoc({ reset: event.detail.resetComposerState })
    }

    window.addEventListener(
      COMPOSER_SUMMARIES_REFRESH_EVENT,
      handleSummariesRefresh
    )

    return () => {
      window.removeEventListener(
        COMPOSER_SUMMARIES_REFRESH_EVENT,
        handleSummariesRefresh
      )
    }
  }, [getSummariesForDoc, projectId])

  useEffect(() => {
    const handleSummaryDeleted = (event: Event) => {
      if (!docId || !isComposerSummaryDeletedEvent(event)) {
        return
      }

      const { projectId: eventProjectId, paragraphId } = event.detail
      if (eventProjectId !== projectId) {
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
            generationTarget: undefined,
            generationId: undefined,
            streamingText: undefined,
            activityText: undefined,
          },
        },
        error: null,
      }))
    },
    []
  )

  const { generateSummary, generateDocument, retry, cancelGeneration } =
    useComposerSummaryGeneration({
      projectId,
      docId: activeDocId,
      summaries: state.summaries,
      setState,
      refreshSummaries: getSummariesForDoc,
      agentGeneratorRef,
    })
  const {
    regenerateSummary,
    deleteSummary,
    updateSummary,
    createSummary,
    createEmptySummary,
    updateSyncStatus,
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
