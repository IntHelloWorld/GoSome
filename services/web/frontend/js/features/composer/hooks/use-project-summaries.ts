import { useState, useCallback, useEffect, useRef } from 'react'
import { getJSON } from '@/infrastructure/fetch-json'
import { useProjectContext } from '@/shared/context/project-context'
import type { ComposerSummaryDto } from '../types/composer-summary'
import {
  COMPOSER_SUMMARY_DELETED_EVENT,
  COMPOSER_SUMMARIES_REFRESH_EVENT,
  isComposerSummariesRefreshEvent,
  isComposerSummaryDeletedEvent,
} from '../utils/composer-summary-events'

interface ProjectSummariesState {
  summaries: ComposerSummaryDto[]
  loading: boolean
  error: Error | null
}

const projectSummariesCache = new Map<string, ComposerSummaryDto[]>()

export function useProjectSummaries() {
  const { projectId } = useProjectContext()
  const cachedSummaries = projectSummariesCache.get(projectId) ?? []
  const latestFetchRequestIdRef = useRef(0)
  const [state, setState] = useState<ProjectSummariesState>({
    summaries: cachedSummaries,
    loading: cachedSummaries.length === 0,
    error: null,
  })

  const fetchSummaries = useCallback(
    async (options: { reset?: boolean } = {}) => {
      const requestId = latestFetchRequestIdRef.current + 1
      latestFetchRequestIdRef.current = requestId
      if (options.reset) {
        projectSummariesCache.delete(projectId)
      }

      setState(prev => ({
        ...prev,
        summaries: options.reset ? [] : prev.summaries,
        loading: options.reset || prev.summaries.length === 0,
        error: null,
      }))
      try {
        const response = await getJSON<{ summaries: ComposerSummaryDto[] }>(
          `/project/${projectId}/summaries`
        )
        if (requestId !== latestFetchRequestIdRef.current) {
          return
        }
        projectSummariesCache.set(projectId, response.summaries)
        setState({
          summaries: response.summaries,
          loading: false,
          error: null,
        })
      } catch (error) {
        console.error('[useProjectSummaries] Failed to fetch:', error)
        if (requestId !== latestFetchRequestIdRef.current) {
          return
        }
        setState(prev => ({ ...prev, loading: false, error: error as Error }))
      }
    },
    [projectId]
  )

  useEffect(() => {
    fetchSummaries()
  }, [fetchSummaries])

  useEffect(() => {
    const handleSummariesRefresh = (event: Event) => {
      if (!isComposerSummariesRefreshEvent(event)) {
        return
      }

      if (event.detail.projectId !== projectId) {
        return
      }

      void fetchSummaries({ reset: event.detail.resetComposerState })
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
  }, [fetchSummaries, projectId])

  useEffect(() => {
    const handleSummaryDeleted = (event: Event) => {
      if (!isComposerSummaryDeletedEvent(event)) {
        return
      }

      const { projectId: eventProjectId, docId, paragraphId } = event.detail
      if (eventProjectId !== projectId) {
        return
      }

      setState(prev => {
        const summaries = prev.summaries.filter(
          summary =>
            summary.docId !== docId || summary.paragraphId !== paragraphId
        )
        projectSummariesCache.set(projectId, summaries)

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
  }, [projectId])

  return { ...state, refetch: fetchSummaries }
}
