import { useCallback } from 'react'
import { FetchError } from '@/infrastructure/fetch-json'
import {
  generateDocumentStream,
  generateSummaryStream,
} from './composer-summaries-client'
import {
  clearAbortController,
  ComposerSummaries,
  getPreviousSyncStatus,
  setAbortController,
  type SetComposerSummariesState,
  updateSummaryEntry,
} from './composer-summaries-state'

interface UseComposerSummaryGenerationParams {
  projectId: string
  docId: string
  summaries: ComposerSummaries
  setState: SetComposerSummariesState
  refreshSummaries: () => Promise<void>
}

interface GenerateSummaryParams {
  paragraphId: string
  text: string
  language: string
  sectionTitle?: string
  currentSummaryText?: string
  force?: boolean
}

export function useComposerSummaryGeneration({
  projectId,
  docId,
  summaries,
  setState,
  refreshSummaries,
}: UseComposerSummaryGenerationParams) {
  const generateSummary = useCallback(async ({
    paragraphId,
    text,
    language,
    sectionTitle,
    currentSummaryText,
    force = false,
  }: GenerateSummaryParams) => {
    if (!force && currentSummaryText && currentSummaryText.trim().length > 0) {
      return
    }

    const summaryId = paragraphId
    const existingSummary = summaries[summaryId]
    const abortController = new AbortController()

    setState(prev => {
      const existingSummary = prev.summaries[summaryId]
      const fallbackSummary =
        currentSummaryText !== undefined ? currentSummaryText : ''
      const nextState = setAbortController(prev, summaryId, abortController)

      return {
        ...nextState,
        summaries: {
          ...nextState.summaries,
          [summaryId]: {
            ...(existingSummary ? existingSummary : {
              paragraphId,
              summary: fallbackSummary,
              syncStatus: 'empty',
            }),
            summary: existingSummary ? existingSummary.summary : fallbackSummary,
            status: 'generating',
            _prevSyncStatus: existingSummary?.syncStatus ?? 'empty',
            errorTarget: undefined,
            streamingText: '',
          }
        }
      }
    })

    try {
      await generateSummaryStream({
        projectId,
        docId,
        paragraphId,
        paragraphText: text,
        language,
        sectionTitle,
        expectedVersion: existingSummary?.summaryVersion,
        signal: abortController.signal,
        onChunk: chunk => {
          setState(prev =>
            updateSummaryEntry(prev, summaryId, summary => ({
              ...summary,
              streamingText: (summary.streamingText || '') + chunk,
            }))
          )
        }
      })

      setState(prev =>
        updateSummaryEntry(prev, summaryId, summary => ({
          ...summary,
          streamingText: undefined,
        }))
      )

      await refreshSummaries()

      setState(prev =>
        updateSummaryEntry(prev, summaryId, summary => ({
          ...summary,
          status: 'completed',
          syncStatus: 'synced',
          _prevSyncStatus: undefined,
          errorTarget: undefined,
        }))
      )
    } catch (error) {
      if ((error as Error).name === 'AbortError') {
        setState(prev =>
          updateSummaryEntry(prev, summaryId, summary => ({
            ...summary,
            status: summary.summary ? 'completed' : undefined,
            syncStatus: getPreviousSyncStatus(summary, 'empty'),
            _prevSyncStatus: undefined,
            errorTarget: undefined,
            streamingText: undefined,
          }))
        )
        return
      }

      console.error('Failed to generate summary stream:', error)
      setState(prev => ({
        ...updateSummaryEntry(prev, summaryId, summary => ({
          ...summary,
          status: 'error',
          syncStatus: getPreviousSyncStatus(summary, 'empty'),
          errorTarget: 'summary',
          _prevSyncStatus: undefined,
          streamingText: undefined,
        })),
        error: error as FetchError
      }))
    } finally {
      setState(prev => clearAbortController(prev, summaryId))
    }
  }, [docId, projectId, refreshSummaries, setState, summaries])

  const generateDocument = useCallback(async (
    paragraphId: string,
    summary: string,
    onChunk?: (chunk: string, isFirstChunk: boolean) => void
  ) => {
    const existingSummary = summaries[paragraphId]
    if (!existingSummary) return

    const abortController = new AbortController()

    setState(prev => {
      const nextState = setAbortController(prev, paragraphId, abortController)
      return updateSummaryEntry(nextState, paragraphId, existing => ({
        ...existing,
        status: 'generating',
        _prevSyncStatus: existing.syncStatus || 'synced',
        errorTarget: undefined,
      }))
    })

    try {
      let fullContent = ''
      let streamedContent = ''
      let isFirstChunk = true

      fullContent = await generateDocumentStream({
        projectId,
        docId,
        paragraphId,
        summary,
        signal: abortController.signal,
        onChunk: chunk => {
          if (onChunk) {
            onChunk(chunk, isFirstChunk)
          }
          isFirstChunk = false

          if (!onChunk) {
            streamedContent += chunk
            setState(prev =>
              updateSummaryEntry(prev, paragraphId, summ => ({
                ...summ,
                streamingText: streamedContent
              }))
            )
          }
        }
      })

      setState(prev => ({
        ...updateSummaryEntry(prev, paragraphId, existing => ({
          ...existing,
          status: 'completed',
          syncStatus: 'synced',
          errorTarget: undefined,
          streamingText: undefined
        })),
        error: null
      }))
      return fullContent
    } catch (error) {
      if ((error as Error).name === 'AbortError') {
        setState(prev =>
          updateSummaryEntry(prev, paragraphId, summ => ({
            ...summ,
            status: 'completed',
            syncStatus: getPreviousSyncStatus(summ, 'synced'),
            _prevSyncStatus: undefined,
            errorTarget: undefined,
            streamingText: undefined,
          }))
        )
        return undefined
      }

      console.error('Failed to generate document stream:', error)
      setState(prev => ({
        ...updateSummaryEntry(prev, paragraphId, summ => ({
          ...summ,
          status: 'error',
          syncStatus: getPreviousSyncStatus(summ, 'synced'),
          errorTarget: 'document',
          _prevSyncStatus: undefined,
          streamingText: undefined
        })),
        error: error as FetchError
      }))
      return undefined
    } finally {
      setState(prev => clearAbortController(prev, paragraphId))
    }
  }, [docId, projectId, setState, summaries])

  const retry = useCallback(async (
    paragraphId: string,
    text: string,
    currentSummaryText?: string,
    force = false,
    onChunk?: (chunk: string, isFirstChunk: boolean) => void
  ) => {
    const summary = summaries[paragraphId]
    if (!summary?.errorTarget) return

    const target = summary.errorTarget
    if (
      target === 'summary' &&
      !force &&
      currentSummaryText &&
      currentSummaryText.trim().length > 0
    ) {
      return
    }

    setState(prev =>
      updateSummaryEntry(prev, paragraphId, existing => ({
        ...existing,
        status: 'generating',
        errorTarget: undefined,
      }))
    )

    if (target === 'document') {
      await generateDocument(paragraphId, summary.summary, onChunk)
      return
    }

    await generateSummary({
      paragraphId,
      text,
      language: 'en',
      currentSummaryText: currentSummaryText || summary.summary,
      force: true,
    })
  }, [generateDocument, generateSummary, setState, summaries])

  const cancelGeneration = useCallback((paragraphId: string) => {
    setState(prev => {
      const controller = prev.abortControllers[paragraphId]
      if (controller) {
        controller.abort()
      }
      return prev
    })
  }, [setState])

  return {
    generateSummary,
    generateDocument,
    retry,
    cancelGeneration,
  }
}
