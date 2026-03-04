import React, { useState, useCallback, useEffect } from 'react'
import { SchemaSummary, SyncStatus } from '../types/schema-summary'
import { putJSON, getJSON, deleteJSON, postJSON } from '@/infrastructure/fetch-json'
import { useProjectContext } from '@/shared/context/project-context'
import { FetchError } from '@/infrastructure/fetch-json'

// Retry helper with exponential backoff
async function withRetry<T>(
  fn: () => Promise<T>,
  maxRetries = 3,
  initialDelay = 1000
): Promise<T> {
  let lastError: Error
  for (let i = 0; i < maxRetries; i++) {
    try {
      return await fn()
    } catch (error) {
      lastError = error as Error
      if (i < maxRetries - 1) {
        const delay = initialDelay * Math.pow(2, i)
        console.error(`Request failed, retrying in ${delay}ms... (attempt ${i + 1}/${maxRetries})`, error)
        await new Promise(resolve => setTimeout(resolve, delay))
      }
    }
  }
  throw lastError!
}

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
  generateSummary: (paragraphId: string, text: string, language: string, sectionTitle?: string, currentSummaryText?: string, force?: boolean) => Promise<void>
  regenerateSummary: (summaryId: string) => Promise<void>
  deleteSummary: (summaryId: string) => Promise<void>
  updateSummary: (summaryId: string, summary: string, sectionTitle?: string, sectionLevel?: number, from?: number, to?: number) => Promise<void>
  createSummary: (params: { paragraphId: string; summary: string; sectionTitle?: string; sectionLevel?: number; from: number; to: number }) => Promise<void>
  setLanguage: (language: string) => void
  generateDocument: (paragraphId: string, summary: string) => Promise<string | undefined>
  updateSyncStatus: (paragraphId: string, status: SyncStatus) => void
  retry: (paragraphId: string, text: string, currentSummaryText?: string, force?: boolean) => Promise<void>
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
      const response = await withRetry(() => getJSON<{ summaries: SchemaSummary[] }>(
        `/project/${projectId}/docs/${docId}/summaries`
      ))
      const summariesMap: SchemaSummaries = {}
      for (const summary of response.summaries) {
        summariesMap[summary.paragraphId] = summary
      }
      setState(prev => ({
        ...prev,
        summaries: summariesMap,
        loading: false,
        error: null
      }))
    } catch (error) {
      console.error('Failed to get summaries after retries:', error)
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

  const generateSummary = useCallback(async (paragraphId: string, text: string, language: string, sectionTitle?: string, currentSummaryText?: string, force = false) => {
    console.log('[SchemaSummariesContext] generateSummary triggered', { paragraphId, force, hasContent: !!currentSummaryText })
    // Check if we should prompt for confirmation
    if (!force && currentSummaryText && currentSummaryText.trim().length > 0) {
      console.log('[SchemaSummariesContext] generateSummary blocked: confirmation required')
      return // Component should handle confirmation UI
    }

    const summaryId = paragraphId

    // Optimistically add the summary in 'generating' state
    setState(prev => {
      const existingSummary = prev.summaries[summaryId]
      const fallbackSummary = currentSummaryText !== undefined ? currentSummaryText : ''
      return {
        ...prev,
        summaries: {
          ...prev.summaries,
          [summaryId]: {
            ...(existingSummary ? existingSummary : {
              id: summaryId,
              docId,
              paragraphId,
              from: 0,
              to: 0,
              createdAt: new Date(),
            }),
            summary: existingSummary ? existingSummary.summary : fallbackSummary,
            updatedAt: new Date(),
            status: 'generating',
            syncStatus: 'generating' as SyncStatus,
            language,
            errorTarget: undefined,
          }
        }
      }
    })

    try {
      const storedModel = localStorage.getItem('schema-panel-ai-model')
      const storedBaseUrl = localStorage.getItem('schema-panel-ai-base-url')
      const storedApiKey = localStorage.getItem('schema-panel-ai-api-key')

      const aiConfig = storedApiKey ? {
        model: storedModel,
        baseUrl: storedBaseUrl,
        apiKey: storedApiKey
      } : undefined;

      // Call the API to generate summary
      await withRetry(() => postJSON<{ summary: SchemaSummary }>(
        `/project/${projectId}/docs/${docId}/summaries/${paragraphId}/generate`,
        {
          body: {
            paragraphText: text,
            language,
            sectionTitle,
            aiConfig
          }
        }
      ))
      // Refresh summaries after generation
      await getSummariesForDoc()
    } catch (error) {
      console.error('Failed to generate summary after retries:', error)
      setState(prev => ({
        summaries: {
          ...prev.summaries,
          [summaryId]: {
            ...prev.summaries[summaryId]!,
            status: 'error',
            syncStatus: 'error' as SyncStatus,
            updatedAt: new Date(),
            errorTarget: 'summary',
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
          syncStatus: 'generating' as SyncStatus,
          errorTarget: undefined,
        }
      }
    }))

    try {
      // Call the API to regenerate summary (same endpoint as generate)
      await withRetry(() => putJSON<{ summary: SchemaSummary }>(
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
      ))
      // Refresh summaries after regeneration
      await getSummariesForDoc()
    } catch (error) {
      console.error('Failed to regenerate summary after retries:', error)
      setState(prev => ({
        summaries: {
          ...prev.summaries,
          [summaryId]: {
            ...prev.summaries[summaryId]!,
            status: 'error' as const,
            syncStatus: 'error' as SyncStatus,
            updatedAt: new Date(),
            errorTarget: 'summary',
          }
        },
        error: error as FetchError
      }))
    }
  }, [projectId, docId, state.summaries, getSummariesForDoc])

  const deleteSummary = useCallback(async (summaryId: string) => {
    const existingSummary = state.summaries[summaryId]
    if (!existingSummary) return

    // Optimistically update state
    setState(prev => ({
      summaries: {
        ...prev.summaries,
        [summaryId]: {
          ...prev.summaries[summaryId]!,
          status: 'deleting' as const,
        }
      }
    }))

    try {
      await withRetry(() => deleteJSON(
        `/project/${projectId}/docs/${docId}/summaries/${existingSummary.paragraphId}`
      ))

      // Remove from state after successful deletion
      setState(prev => {
        const summaries = { ...prev.summaries }
        delete summaries[summaryId]
        return { summaries }
      })
    } catch (error) {
      console.error('[SchemaSummaries] deleteSummary: Failed', error)
      // Restore the summary in state
      setState(prev => ({
        summaries: {
          ...prev.summaries,
          [summaryId]: existingSummary,
        },
        error: error as FetchError
      }))
    }
  }, [projectId, docId, state.summaries])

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
      const response = await withRetry(() => putJSON<{ summary: SchemaSummary }>(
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
      ))
      setState(prev => ({
        summaries: {
          ...prev.summaries,
          [summaryId]: {
            ...response.summary,
            status: 'completed',
            syncStatus: 'edited' as SyncStatus,
            errorTarget: undefined,
          }
        },
        error: null
      }))
    } catch (error) {
      console.error('[SchemaSummaries] Failed to update summary after retries:', error)
      setState(prev => ({
        summaries: {
          ...prev.summaries,
          [summaryId]: {
            ...prev.summaries[summaryId]!,
            status: 'error' as const,
            syncStatus: 'error' as SyncStatus,
            updatedAt: new Date(),
            errorTarget: undefined, // Update failures usually don't map to a specific retry button yet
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
    language?: string
  }) => {
    const summaryId = params.paragraphId

    try {
      const response = await withRetry(() => putJSON<{ summary: SchemaSummary }>(
        `/project/${projectId}/docs/${docId}/summaries/${params.paragraphId}`,
        {
          body: {
            summary: params.summary,
            sectionTitle: params.sectionTitle,
            sectionLevel: params.sectionLevel,
            language: params.language || 'en',
            from: params.from,
            to: params.to,
          }
        }
      ))
      setState(prev => ({
        ...prev,
        summaries: {
          ...prev.summaries,
          [summaryId]: {
            ...response.summary,
            status: 'completed',
            syncStatus: 'edited' as SyncStatus,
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
          [summaryId]: {
            id: summaryId,
            docId,
            paragraphId: params.paragraphId,
            from: params.from,
            to: params.to,
            summary: params.summary,
            sectionTitle: params.sectionTitle,
            sectionLevel: params.sectionLevel,
            language: params.language || 'en',
            createdAt: new Date(),
            updatedAt: new Date(),
            status: 'error' as const,
            syncStatus: 'error' as SyncStatus,
          }
        }
      }))
    }
  }, [projectId, docId])

  // Generate document from summary (inserts summary into the document)
  const generateDocument = useCallback(async (paragraphId: string, summary: string) => {
    const existingSummary = state.summaries[paragraphId]
    if (!existingSummary) return

    // Set status to generating before API call
    setState(prev => ({
      summaries: {
        ...prev.summaries,
        [paragraphId]: {
          ...prev.summaries[paragraphId]!,
          status: 'generating' as const,
          syncStatus: 'generating' as SyncStatus,
          errorTarget: 'document',
        }
      }
    }))

    try {
      const storedModel = localStorage.getItem('schema-panel-ai-model')
      const storedBaseUrl = localStorage.getItem('schema-panel-ai-base-url')
      const storedApiKey = localStorage.getItem('schema-panel-ai-api-key')

      const aiConfig = storedApiKey ? {
        model: storedModel,
        baseUrl: storedBaseUrl,
        apiKey: storedApiKey
      } : undefined;

      const response = await withRetry(() => postJSON<{ documentContent: string }>(
        `/project/${projectId}/docs/${docId}/summaries/${paragraphId}/generate-doc`,
        {
          body: {
            summary,
            aiConfig
          }
        }
      ))
      // Update sync status to 'synced' on success
      setState(prev => ({
        summaries: {
          ...prev.summaries,
          [paragraphId]: {
            ...prev.summaries[paragraphId]!,
            status: 'completed' as const,
            syncStatus: 'synced' as SyncStatus,
            updatedAt: new Date(),
            errorTarget: undefined,
          }
        },
        error: null
      }))
      return response.documentContent
    } catch (error) {
      console.error('Failed to generate document after retries:', error)
      setState(prev => ({
        summaries: {
          ...prev.summaries,
          [paragraphId]: {
            ...prev.summaries[paragraphId]!,
            status: 'error' as const,
            syncStatus: 'error' as SyncStatus,
            updatedAt: new Date(),
            errorTarget: 'document',
          }
        },
        error: error as FetchError
      }))
    }
  }, [projectId, docId, state.summaries])

  // Update sync status (used for document change detection)
  const updateSyncStatus = useCallback((paragraphId: string, status: SyncStatus) => {
    setState(prev => {
      const existingSummary = prev.summaries[paragraphId]
      if (!existingSummary) return prev

      return {
        summaries: {
          ...prev.summaries,
          [paragraphId]: {
            ...existingSummary,
            syncStatus: status,
            updatedAt: new Date(),
          }
        }
      }
    })
  }, [])

  // Retry action for error recovery
  const retry = useCallback(async (paragraphId: string, text: string, currentSummaryText?: string, force = false) => {
    console.log('[SchemaSummariesContext] retry triggered', { paragraphId, force })
    const summary = state.summaries[paragraphId]
    if (!summary) return

    // Clear error state and retry the last operation
    if (summary.syncStatus === 'error') {
      const target = summary.errorTarget

      if (target === 'summary' && !force && currentSummaryText && currentSummaryText.trim().length > 0) {
        console.log('[SchemaSummariesContext] retry blocked: confirmation required')
        return // Component should handle confirmation UI
      }

      // Clear the error state first
      setState(prev => ({
        summaries: {
          ...prev.summaries,
          [paragraphId]: {
            ...prev.summaries[paragraphId]!,
            status: 'generating' as const,
            syncStatus: 'generating' as SyncStatus,
            updatedAt: new Date(),
            errorTarget: target,
          }
        }
      }))

      if (target === 'document') {
        // Retry document generation
        await generateDocument(paragraphId, summary.summary)
      } else {
        // Retry summary generation by default
        await generateSummary(paragraphId, text, summary.language, undefined, currentSummaryText || summary.summary, true)
      }
    }
  }, [state.summaries, generateSummary, generateDocument])

  const actions = {
    generateSummary,
    regenerateSummary,
    deleteSummary,
    updateSummary,
    createSummary,
    setLanguage,
    generateDocument,
    updateSyncStatus,
    retry,
  }

  return (
    <SchemaSummariesContext.Provider value={{ state, actions, getSummariesForDoc }}>
      {children}
    </SchemaSummariesContext.Provider>
  )
}
