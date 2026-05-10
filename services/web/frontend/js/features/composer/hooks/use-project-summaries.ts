import { useState, useCallback, useEffect } from 'react'
import { getJSON } from '@/infrastructure/fetch-json'
import { useProjectContext } from '@/shared/context/project-context'
import type { ComposerSummaryDto } from '../types/composer-summary'
import {
  COMPOSER_SUMMARY_DELETED_EVENT,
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
  const [state, setState] = useState<ProjectSummariesState>({
    summaries: cachedSummaries,
    loading: cachedSummaries.length === 0,
    error: null,
  })

  const fetchSummaries = useCallback(async () => {
    setState(prev => ({
      ...prev,
      loading: prev.summaries.length === 0,
      error: null,
    }))
    try {
      const response = await getJSON<{ summaries: ComposerSummaryDto[] }>(
        `/project/${projectId}/summaries`
      )
      projectSummariesCache.set(projectId, response.summaries)
      setState({ summaries: response.summaries, loading: false, error: null })
    } catch (error) {
      console.error('[useProjectSummaries] Failed to fetch:', error)
      setState(prev => ({ ...prev, loading: false, error: error as Error }))
    }
  }, [projectId])

  useEffect(() => {
    fetchSummaries()
  }, [fetchSummaries])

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
