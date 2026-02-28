import React, { useState, useCallback, useEffect } from 'react'
import { SchemaSummary } from '../types/schema-summary'
import { putJSON, getJSON } from '@/infrastructure/fetch-json'
import { useProjectContext } from '@/shared/context/project-context'
import { FetchError } from '@/infrastructure/fetch-json'

export type SchemaSummaries = Record<string, SchemaSummary>

interface SchemaSummariesState {
  summaries: SchemaSummaries
  loading: boolean
  error: FetchError | null
}

const SchemaSummariesContext = React.createContext<{
  state: SchemaSummariesState
  actions: SchemaSummariesActions
  getSummariesForDoc: () => Promise<void>
} | null>(null)

interface SchemaSummariesActions {
  generateSummary: (paragraphId: string, text: string, language: string) => Promise<void>
  regenerateSummary: (summaryId: string) => Promise<void>
  deleteSummary: (summaryId: string) => Promise<void>
  updateSummary: (summaryId: string, summary: string, sectionTitle?: string, sectionLevel?: number, from?: number, to?: number) => Promise<void>
  createSummary: (params: { paragraphId: string; summary: string; sectionTitle?: string; sectionLevel?: number; from: number; to: number }) => Promise<void>
  setLanguage: (language: string) => void
}

export const useSchemaSummaries = () => {
  const context = React.useContext(SchemaSummariesContext)
  if (!context) {
    throw new Error('useSchemaSummaries must be used within SchemaSummariesProvider')
  }
  return context
}

export const SchemaSummariesProvider: React.FC<{
  children: React.ReactNode
  docId: string
}> = ({ children, docId }) => {
  const { projectId } = useProjectContext()
  const [state, setState] = useState<SchemaSummariesState>({ summaries: {}, loading: false, error: null })

  const getSummariesForDoc = useCallback(async () => {
    setState(prev => ({ ...prev, loading: true, error: null }))
    try {
      const response = await getJSON<{ summaries: SchemaSummary[] }>(
        `/project/${projectId}/docs/${docId}/summaries`
      )
      const summariesMap: SchemaSummaries = {}
      for (const summary of response.summaries) {
        summariesMap[summary.id] = summary
      }
      setState(prev => ({
        ...prev,
        summaries: summariesMap,
        loading: false,
        error: null
      }))
    } catch (error) {
      setState(prev => ({
        ...prev,
        loading: false,
        error: error as FetchError
      }))
    }
  }, [projectId, docId])

  // Load summaries on mount
  useEffect(() => {
    getSummariesForDoc()
  }, [getSummariesForDoc])

  const generateSummary = useCallback(async (paragraphId: string, text: string, language: string) => {
    const summaryId = `${docId}-${paragraphId}`
    
    // Optimistically add the summary in 'generating' state
    setState(prev => ({
      summaries: {
        ...prev.summaries,
        [summaryId]: {
          id: summaryId,
          docId,
          paragraphId,
          from: 0,
          to: 0,
          summary: '',
          createdAt: new Date(),
          updatedAt: new Date(),
          status: 'generating',
          language,
        }
      }
    }))

    try {
      // Call the API to generate summary
      await putJSON<{ summary: SchemaSummary }>(
        `/project/${projectId}/docs/${docId}/summaries/${paragraphId}`,
        {
          body: {
            summary: '',
            sectionTitle: undefined,
            sectionLevel: undefined,
            language,
            from: 0,
            to: 0
          }
        }
      )
      // Refresh summaries after generation
      await getSummariesForDoc()
    } catch (error) {
      setState(prev => ({
        summaries: {
          ...prev.summaries,
          [summaryId]: {
            ...prev.summaries[summaryId]!,
            status: 'error',
            updatedAt: new Date(),
          }
        },
        error: error as FetchError
      }))
    }
  }, [projectId, docId, getSummariesForDoc])

  const regenerateSummary = useCallback(async (summaryId: string) => {
    const summary = state.summaries[summaryId]
    if (!summary) return

    setState(prev => ({
      summaries: {
        ...prev.summaries,
        [summaryId]: {
          ...prev.summaries[summaryId]!,
          status: 'generating' as const,
        }
      }
    }))

    try {
      // Call the API to regenerate summary (same endpoint as generate)
      await putJSON<{ summary: SchemaSummary }>(
        `/project/${projectId}/docs/${docId}/summaries/${summary.paragraphId}`,
        {
          body: {
            summary: summary.summary,
            sectionTitle: summary.sectionTitle,
            sectionLevel: summary.sectionLevel,
            language: summary.language,
            from: summary.from,
            to: summary.to
          }
        }
      )
      // Refresh summaries after regeneration
      await getSummariesForDoc()
    } catch (error) {
      setState(prev => ({
        summaries: {
          ...prev.summaries,
          [summaryId]: {
            ...prev.summaries[summaryId]!,
            status: 'error' as const,
            updatedAt: new Date(),
          }
        },
        error: error as FetchError
      }))
    }
  }, [projectId, docId, state.summaries, getSummariesForDoc])

  const deleteSummary = useCallback(async (summaryId: string) => {
    setState(prev => {
      const summaries = { ...prev.summaries }
      delete summaries[summaryId]
      return { summaries }
    })
    // Note: Backend delete endpoint not specified, implement when available
  }, [])

  const updateSummary = useCallback(async (
    summaryId: string,
    summary: string,
    sectionTitle?: string,
    sectionLevel?: number,
    from?: number,
    to?: number
  ) => {
    const existingSummary = state.summaries[summaryId]
    if (!existingSummary) return

    try {
      const response = await putJSON<{ summary: SchemaSummary }>(
        `/project/${projectId}/docs/${docId}/summaries/${existingSummary.paragraphId}`,
        {
          body: {
            summary,
            sectionTitle,
            sectionLevel,
            language: existingSummary.language,
            from: from ?? existingSummary.from,
            to: to ?? existingSummary.to
          }
        }
      )
      // Update local state with the response
      setState(prev => ({
        summaries: {
          ...prev.summaries,
          [summaryId]: {
            ...prev.summaries[summaryId]!,
            summary,
            sectionTitle,
            sectionLevel,
            from: from ?? existingSummary.from,
            to: to ?? existingSummary.to,
            updatedAt: new Date(),
            status: 'completed' as const,
          }
        },
        error: null
      }))
    } catch (error) {
      setState(prev => ({
        summaries: {
          ...prev.summaries,
          [summaryId]: {
            ...prev.summaries[summaryId]!,
            status: 'error' as const,
            updatedAt: new Date(),
          }
        },
        error: error as FetchError
      }))
    }
  }, [projectId, docId, state.summaries])

  const setLanguage = useCallback((language: string) => {
    // Language is stored per summary, not globally
  }, [])

  const createSummary = useCallback(async (params: {
    paragraphId: string
    summary: string
    sectionTitle?: string
    sectionLevel?: number
    from: number
    to: number
  }) => {
    const summaryId = `${docId}-${params.paragraphId}`

    try {
      const response = await putJSON<{ summary: SchemaSummary }>(
        `/project/${projectId}/docs/${docId}/summaries/${params.paragraphId}`,
        {
          body: {
            summary: params.summary,
            sectionTitle: params.sectionTitle,
            sectionLevel: params.sectionLevel,
            language: 'en',
            from: params.from,
            to: params.to,
            status: 'completed',
          }
        }
      )
      // Update local state with the response
      setState(prev => ({
        ...prev,
        summaries: {
          ...prev.summaries,
          [summaryId]: response.summary,
        },
        error: null
      }))
    } catch (error) {
      setState(prev => ({
        ...prev,
        error: error as FetchError
      }))
    }
  }, [projectId, docId])
  const actions = {
    generateSummary,
    regenerateSummary,
    deleteSummary,
    updateSummary,
    createSummary,
    setLanguage,
  }

  return (
    <SchemaSummariesContext.Provider value={{ state, actions, getSummariesForDoc }}>
      {children}
    </SchemaSummariesContext.Provider>
  )
}
