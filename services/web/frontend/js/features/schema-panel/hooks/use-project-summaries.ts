import { useState, useCallback, useEffect } from 'react'
import { getJSON } from '@/infrastructure/fetch-json'
import { useProjectContext } from '@/shared/context/project-context'
import type { SchemaSummary } from '../types/schema-summary'

interface ProjectSummariesState {
    summaries: SchemaSummary[]
    loading: boolean
    error: Error | null
}

/**
 * Fetches all schema summaries across the entire project.
 * Used by the Overview tab to display a project-wide view.
 */
export function useProjectSummaries() {
    const { projectId } = useProjectContext()
    const [state, setState] = useState<ProjectSummariesState>({
        summaries: [],
        loading: true,
        error: null,
    })

    const fetchSummaries = useCallback(async () => {
        setState(prev => ({ ...prev, loading: true, error: null }))
        try {
            const response = await getJSON<{ summaries: SchemaSummary[] }>(
                `/project/${projectId}/summaries`
            )
            setState({ summaries: response.summaries, loading: false, error: null })
        } catch (error) {
            console.error('[useProjectSummaries] Failed to fetch:', error)
            setState(prev => ({ ...prev, loading: false, error: error as Error }))
        }
    }, [projectId])

    useEffect(() => {
        fetchSummaries()
    }, [fetchSummaries])

    return { ...state, refetch: fetchSummaries }
}
