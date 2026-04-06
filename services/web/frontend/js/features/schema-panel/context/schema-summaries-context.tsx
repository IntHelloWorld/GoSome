import React, { useState, useCallback, useEffect } from 'react'
import type { SchemaSummary, SyncStatus } from '../types/schema-summary'
import { hashText } from '../hooks/use-sync-status'

type SyncStatusOverrideValue = 'synced' | 'summary_unsynced' | 'text_unsynced'

/** Client-only extension for tracking pre-generation sync status during cancellation recovery. */
interface SchemaSummaryInternal extends SchemaSummary {
  _prevSyncStatus?: SyncStatus
}
import { putJSON, getJSON, deleteJSON, postJSON } from '@/infrastructure/fetch-json'
import { useProjectContext } from '@/shared/context/project-context'
import { FetchError } from '@/infrastructure/fetch-json'
import getMeta from '@/utils/meta'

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
  abortControllers: Record<string, AbortController>
}

const SchemaSummariesContext = React.createContext<{
  docId: string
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
  generateDocument: (paragraphId: string, summary: string, onChunk?: (chunk: string, isFirstChunk: boolean) => void) => Promise<string | undefined>
  updateSyncStatus: (paragraphId: string, status: SyncStatus) => void
  updateParagraphHash: (paragraphId: string, hash: string) => void
  retry: (paragraphId: string, text: string, currentSummaryText?: string, force?: boolean, onChunk?: (chunk: string, isFirstChunk: boolean) => void) => Promise<void>
  cancelGeneration: (paragraphId: string) => void
  addVirtualParagraph: (params: { summary: string; insertAfterParagraphId: string; insertPosition: number; sectionTitle?: string; onChunk?: (chunk: string, isFirstChunk: boolean) => void }) => Promise<void>
  deleteVirtualParagraph: (paragraphId: string) => Promise<void>
  setSyncStatusOverride: (paragraphId: string, status: SyncStatusOverrideValue) => Promise<void>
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
  const [state, setState] = useState<SchemaSummariesState>({ summaries: {}, loading: false, error: null, abortControllers: {} })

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
      setState(prev => {
        // Merge backend data with existing local state to preserve
        // client-only fields like paragraphHash and syncStatus overrides
        const merged: SchemaSummaries = {}
        for (const [id, backendSummary] of Object.entries(summariesMap)) {
          const existing = prev.summaries[id]
          merged[id] = existing
            ? { ...backendSummary, paragraphHash: existing.paragraphHash ?? backendSummary.paragraphHash, syncStatus: existing.syncStatus ?? backendSummary.syncStatus }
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

  // Load summaries on mount
  useEffect(() => {
    getSummariesForDoc()
  }, [getSummariesForDoc])

  const generateSummary = useCallback(async (paragraphId: string, text: string, language: string, sectionTitle?: string, currentSummaryText?: string, force = false) => {
    console.log('[SchemaSummariesContext] generateSummary triggered', { paragraphId, force, hasContent: !!currentSummaryText })
    if (!force && currentSummaryText && currentSummaryText.trim().length > 0) {
      console.log('[SchemaSummariesContext] generateSummary blocked: confirmation required')
      return // Component should handle confirmation UI
    }

    const summaryId = paragraphId
    const abortController = new AbortController()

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
            _prevSyncStatus: existingSummary?.syncStatus || ('empty' as SyncStatus),
            language,
            errorTarget: undefined,
            streamingText: '',
          }
        },
        abortControllers: {
          ...prev.abortControllers,
          [summaryId]: abortController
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

      const response = await fetch(`/project/${projectId}/docs/${docId}/summaries/${paragraphId}/generate-stream`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Csrf-Token': getMeta('ol-csrfToken') || '',
          Accept: 'text/plain',
        },
        body: JSON.stringify({
          paragraphText: text,
          language,
          sectionTitle,
          aiConfig
        }),
        signal: abortController.signal
      })

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`)
      }

      if (!response.body) {
        throw new Error('ReadableStream not supported')
      }

      const reader = response.body.getReader()
      const decoder = new TextDecoder('utf-8')

      while (true) {
        const { value, done } = await reader.read()
        if (done) break

        const chunk = decoder.decode(value, { stream: true })
        setState(prev => {
          const summary = prev.summaries[summaryId]
          if (!summary) return prev
          return {
            ...prev,
            summaries: {
              ...prev.summaries,
              [summaryId]: {
                ...summary,
                streamingText: (summary.streamingText || '') + chunk
              }
            }
          }
        })
      }

      // Final decoding flush
      decoder.decode()

      setState(prev => {
        const summary = prev.summaries[summaryId]
        if (!summary) return prev
        return {
          ...prev,
          summaries: {
            ...prev.summaries,
            [summaryId]: {
              ...summary,
              streamingText: undefined
            }
          }
        }
      })

      await getSummariesForDoc()

      // Store paragraph text hash for future text-change detection
      const textHash = hashText(text)
      setState(prev => {
        const summary = prev.summaries[summaryId]
        if (!summary) return prev
        return {
          ...prev,
          summaries: {
            ...prev.summaries,
            [summaryId]: {
              ...summary,
              status: 'completed',
              paragraphHash: textHash,
              syncStatus: 'synced' as SyncStatus,
              syncStatusOverride: null,
              _prevSyncStatus: undefined,
            }
          }
        }
      })
    } catch (error) {
      if ((error as Error).name === 'AbortError') {
        console.log('[SchemaSummariesContext] Generation cancelled:', paragraphId)
        setState(prev => {
          const summary = prev.summaries[summaryId]
          if (!summary) return prev
          const restoredStatus = (summary as SchemaSummaryInternal)._prevSyncStatus || 'empty'
          return {
            ...prev,
            summaries: {
              ...prev.summaries,
              [summaryId]: {
                ...summary,
                status: summary.summary ? 'completed' : undefined,
                syncStatus: restoredStatus,
                _prevSyncStatus: undefined,
                streamingText: undefined
              }
            }
          }
        })
        return
      }

      console.error('Failed to generate summary stream:', error)
      setState(prev => ({
        ...prev,
        summaries: {
          ...prev.summaries,
          [summaryId]: {
            ...prev.summaries[summaryId]!,
            status: 'error',
            syncStatus: 'error' as SyncStatus,
            updatedAt: new Date(),
            errorTarget: 'summary',
            streamingText: undefined
          }
        },
        error: error as FetchError
      }))
    } finally {
      setState(prev => {
        const newControllers = { ...prev.abortControllers }
        delete newControllers[summaryId]
        return { ...prev, abortControllers: newControllers }
      })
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
        return { ...prev, summaries }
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
            syncStatus: 'summary_unsynced' as SyncStatus,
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
            syncStatus: 'summary_unsynced' as SyncStatus,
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
  const generateDocument = useCallback(async (paragraphId: string, summary: string, onChunk?: (chunk: string, isFirstChunk: boolean) => void) => {
    const existingSummary = state.summaries[paragraphId]
    if (!existingSummary) return

    const abortController = new AbortController()

    setState(prev => ({
      ...prev,
      summaries: {
        ...prev.summaries,
        [paragraphId]: {
          ...prev.summaries[paragraphId]!,
          status: 'generating' as const,
          syncStatus: 'generating' as SyncStatus,
          errorTarget: 'document',
          streamingText: '',
        }
      },
      abortControllers: {
        ...prev.abortControllers,
        [paragraphId]: abortController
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

      const response = await fetch(`/project/${projectId}/docs/${docId}/summaries/${paragraphId}/generate-doc-stream`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Csrf-Token': getMeta('ol-csrfToken') || '',
          Accept: 'text/plain',
        },
        body: JSON.stringify({
          summary,
          sectionTitle: existingSummary.sectionTitle,
          aiConfig
        }),
        signal: abortController.signal
      })

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`)
      }

      if (!response.body) {
        throw new Error('ReadableStream not supported')
      }

      const reader = response.body.getReader()
      const decoder = new TextDecoder('utf-8')
      let fullContent = ''
      let isFirstChunk = true

      while (true) {
        const { value, done } = await reader.read()
        if (done) break

        const chunk = decoder.decode(value, { stream: true })
        if (chunk) {
          fullContent += chunk

          if (onChunk) {
            onChunk(chunk, isFirstChunk)
          }
          isFirstChunk = false
        }

        // Still update the local state so the streaming text can potentially be read or stored (though we might not render it in the summary panel anymore)
        if (!onChunk) {
          setState(prev => {
            const summ = prev.summaries[paragraphId]
            if (!summ) return prev
            return {
              ...prev,
              summaries: {
                ...prev.summaries,
                [paragraphId]: {
                  ...summ,
                  streamingText: fullContent
                }
              }
            }
          })
        }
      }

      setState(prev => ({
        ...prev,
        summaries: {
          ...prev.summaries,
          [paragraphId]: {
            ...prev.summaries[paragraphId]!,
            status: 'completed' as const,
            syncStatus: 'synced' as SyncStatus,
            updatedAt: new Date(),
            errorTarget: undefined,
            streamingText: undefined
          }
        },
        error: null
      }))
      return fullContent
    } catch (error) {
      if ((error as Error).name === 'AbortError') {
        console.log('[SchemaSummariesContext] Document generation cancelled:', paragraphId)
        setState(prev => {
          const summ = prev.summaries[paragraphId]
          if (!summ) return prev
          return {
            ...prev,
            summaries: {
              ...prev.summaries,
              [paragraphId]: {
                ...summ,
                status: 'completed',
                syncStatus: 'synced',
                streamingText: undefined
              }
            }
          }
        })
        return undefined
      }

      console.error('Failed to generate document stream:', error)
      setState(prev => ({
        ...prev,
        summaries: {
          ...prev.summaries,
          [paragraphId]: {
            ...prev.summaries[paragraphId]!,
            status: 'error' as const,
            syncStatus: 'error' as SyncStatus,
            updatedAt: new Date(),
            errorTarget: 'document',
            streamingText: undefined
          }
        },
        error: error as FetchError
      }))
      return undefined
    } finally {
      setState(prev => {
        const newControllers = { ...prev.abortControllers }
        delete newControllers[paragraphId]
        return { ...prev, abortControllers: newControllers }
      })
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

  const updateParagraphHash = useCallback((paragraphId: string, hash: string) => {
    setState(prev => {
      const existingSummary = prev.summaries[paragraphId]
      if (!existingSummary || existingSummary.paragraphHash === hash) return prev
      return {
        ...prev,
        summaries: {
          ...prev.summaries,
          [paragraphId]: {
            ...existingSummary,
            paragraphHash: hash,
          }
        }
      }
    })
  }, [])

  // Retry action for error recovery
  const retry = useCallback(async (paragraphId: string, text: string, currentSummaryText?: string, force = false, onChunk?: (chunk: string, isFirstChunk: boolean) => void) => {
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
        await generateDocument(paragraphId, summary.summary, onChunk)
      } else {
        // Retry summary generation by default
        await generateSummary(paragraphId, text, summary.language, undefined, currentSummaryText || summary.summary, true)
      }
    }
  }, [state.summaries, generateSummary, generateDocument])

  const cancelGeneration = useCallback((paragraphId: string) => {
    setState(prev => {
      const controller = prev.abortControllers[paragraphId]
      if (controller) {
        controller.abort()
      }
      return prev
    })
  }, [])

  const addVirtualParagraph = useCallback(async (params: {
    summary: string
    insertAfterParagraphId: string
    insertPosition: number
    sectionTitle?: string
    onChunk?: (chunk: string, isFirstChunk: boolean) => void
  }) => {
    const virtualId = `virtual-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    const abortController = new AbortController()

    // 1. Create virtual entry in local state
    setState(prev => ({
      ...prev,
      summaries: {
        ...prev.summaries,
        [virtualId]: {
          id: virtualId,
          docId,
          paragraphId: virtualId,
          from: params.insertPosition,
          to: params.insertPosition,
          summary: params.summary,
          sectionTitle: params.sectionTitle,
          createdAt: new Date(),
          updatedAt: new Date(),
          status: 'generating',
          language: 'en',
          syncStatus: 'generating',
          isVirtual: true,
          insertAfter: params.insertAfterParagraphId,
          insertPosition: params.insertPosition,
          streamingText: '',
        }
      },
      abortControllers: {
        ...prev.abortControllers,
        [virtualId]: abortController
      }
    }))

    try {
      // 2. Persist to backend
      await withRetry(() => putJSON<{ summary: SchemaSummary }>(
        `/project/${projectId}/docs/${docId}/summaries/${virtualId}`,
        {
          body: {
            summary: params.summary,
            sectionTitle: params.sectionTitle,
            language: 'en',
            from: params.insertPosition,
            to: params.insertPosition,
            isVirtual: true,
            insertAfter: params.insertAfterParagraphId,
            insertPosition: params.insertPosition,
          }
        }
      ))

      // 3. Directly call generate-doc-stream (avoid stale closure from generateDocument)
      const storedModel = localStorage.getItem('schema-panel-ai-model')
      const storedBaseUrl = localStorage.getItem('schema-panel-ai-base-url')
      const storedApiKey = localStorage.getItem('schema-panel-ai-api-key')

      const aiConfig = storedApiKey ? {
        model: storedModel,
        baseUrl: storedBaseUrl,
        apiKey: storedApiKey
      } : undefined

      const response = await fetch(`/project/${projectId}/docs/${docId}/summaries/${virtualId}/generate-doc-stream`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Csrf-Token': getMeta('ol-csrfToken') || '',
          Accept: 'text/plain',
        },
        body: JSON.stringify({
          summary: params.summary,
          sectionTitle: params.sectionTitle,
          aiConfig
        }),
        signal: abortController.signal
      })

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`)
      }

      if (!response.body) {
        throw new Error('ReadableStream not supported')
      }

      const reader = response.body.getReader()
      const decoder = new TextDecoder('utf-8')
      let fullContent = ''
      let isFirstChunk = true

      while (true) {
        const { value, done } = await reader.read()
        if (done) break

        const chunk = decoder.decode(value, { stream: true })
        if (chunk) {
          fullContent += chunk
          if (params.onChunk) {
            params.onChunk(chunk, isFirstChunk)
          }
          isFirstChunk = false
        }
      }

      // 4. After text is inserted into editor, delete virtual entry
      if (fullContent) {
        await withRetry(() => deleteJSON(
          `/project/${projectId}/docs/${docId}/summaries/${virtualId}`
        ))
        setState(prev => {
          const summaries = { ...prev.summaries }
          delete summaries[virtualId]
          return { ...prev, summaries }
        })
      } else {
        setState(prev => ({
          ...prev,
          summaries: {
            ...prev.summaries,
            [virtualId]: {
              ...prev.summaries[virtualId]!,
              status: 'completed',
              syncStatus: 'synced',
              streamingText: undefined,
            }
          }
        }))
      }
    } catch (error) {
      if ((error as Error).name === 'AbortError') {
        console.log('[SchemaSummaries] Virtual paragraph generation cancelled:', virtualId)
        setState(prev => {
          const summaries = { ...prev.summaries }
          delete summaries[virtualId]
          return { ...prev, summaries }
        })
        return
      }
      console.error('[SchemaSummaries] addVirtualParagraph failed:', error)
      setState(prev => ({
        ...prev,
        summaries: {
          ...prev.summaries,
          [virtualId]: {
            ...prev.summaries[virtualId]!,
            status: 'error',
            syncStatus: 'error',
            errorTarget: 'document',
            streamingText: undefined,
          }
        },
        error: error as FetchError
      }))
    } finally {
      setState(prev => {
        const newControllers = { ...prev.abortControllers }
        delete newControllers[virtualId]
        return { ...prev, abortControllers: newControllers }
      })
    }
  }, [projectId, docId])

  const deleteVirtualParagraph = useCallback(async (paragraphId: string) => {
    try {
      await withRetry(() => deleteJSON(
        `/project/${projectId}/docs/${docId}/summaries/${paragraphId}`
      ))
      setState(prev => {
        const summaries = { ...prev.summaries }
        delete summaries[paragraphId]
        return { ...prev, summaries }
      })
    } catch (error) {
      console.error('[SchemaSummaries] deleteVirtualParagraph failed:', error)
    }
  }, [projectId, docId])

  const setSyncStatusOverride = useCallback(async (paragraphId: string, status: SyncStatusOverrideValue) => {
    const existingSummary = state.summaries[paragraphId]
    if (!existingSummary) return

    // Optimistic update
    setState(prev => {
      const summary = prev.summaries[paragraphId]
      if (!summary) return prev
      return {
        ...prev,
        summaries: {
          ...prev.summaries,
          [paragraphId]: {
            ...summary,
            syncStatusOverride: status,
          }
        }
      }
    })

    try {
      await withRetry(() => putJSON(
        `/project/${projectId}/docs/${docId}/summaries/${paragraphId}/sync-status`,
        { body: { syncStatusOverride: status } }
      ))
    } catch (error) {
      console.error('[SchemaSummaries] setSyncStatusOverride failed:', error)
      // Rollback on failure
      setState(prev => {
        const summary = prev.summaries[paragraphId]
        if (!summary) return prev
        return {
          ...prev,
          summaries: {
            ...prev.summaries,
            [paragraphId]: {
              ...summary,
              syncStatusOverride: existingSummary.syncStatusOverride,
            }
          }
        }
      })
    }
  }, [projectId, docId, state.summaries])

  const actions = {
    generateSummary,
    regenerateSummary,
    deleteSummary,
    updateSummary,
    createSummary,
    setLanguage,
    generateDocument,
    updateSyncStatus,
    updateParagraphHash,
    retry,
    cancelGeneration,
    addVirtualParagraph,
    deleteVirtualParagraph,
    setSyncStatusOverride,
  }

  return (
    <SchemaSummariesContext.Provider value={{ docId, state, actions, getSummariesForDoc }}>
      {children}
    </SchemaSummariesContext.Provider>
  )
}
