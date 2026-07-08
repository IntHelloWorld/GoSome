import { useCallback, type MutableRefObject } from 'react'
import { FetchError } from '@/infrastructure/fetch-json'
import type { AgentLanguage } from '@/features/agent/settings/agent-settings'
import {
  clearAbortController,
  getRestoredSyncStatus,
  setAbortController,
  type ComposerSummaries,
  type SetComposerSummariesState,
  updateSummaryEntry,
} from './composer-summaries-state'

interface UseComposerSummaryGenerationParams {
  projectId: string
  docId: string
  summaries: ComposerSummaries
  setState: SetComposerSummariesState
  refreshSummaries: () => Promise<void>
  agentGeneratorRef: MutableRefObject<ComposerSummaryAgentGenerator | null>
}

interface GenerateSummaryParams {
  paragraphId: string
  text: string
  language: AgentLanguage
  sectionTitle?: string
  currentSummaryText?: string
  force?: boolean
}

export interface ComposerSummaryAgentGenerator {
  generateSummary: (params: {
    projectId: string
    docId: string
    paragraphId: string
    paragraphText: string
    language: AgentLanguage
    sectionTitle?: string
    currentSummaryText?: string
    expectedVersion?: number
    signal: AbortSignal
    onChunk?: (chunk: string) => void
    onActivity?: (activityText: string) => void
  }) => Promise<string>
  generateDocument: (params: {
    projectId: string
    docId: string
    paragraphId: string
    summary: string
    language: AgentLanguage
    sectionTitle?: string
    signal: AbortSignal
    onChunk: (chunk: string) => void
    onActivity?: (activityText: string) => void
  }) => Promise<string>
}

function requireAgentGenerator(
  agentGeneratorRef: MutableRefObject<ComposerSummaryAgentGenerator | null>
) {
  const agentGenerator = agentGeneratorRef.current
  if (!agentGenerator) {
    throw new Error('Schema panel Agent generator is not ready.')
  }
  return agentGenerator
}

export function useComposerSummaryGeneration({
  projectId,
  docId,
  summaries,
  setState,
  refreshSummaries,
  agentGeneratorRef,
}: UseComposerSummaryGenerationParams) {
  const generateSummary = useCallback(
    async ({
      paragraphId,
      text,
      language,
      sectionTitle,
      currentSummaryText,
      force = false,
    }: GenerateSummaryParams) => {
      if (
        !force &&
        currentSummaryText &&
        currentSummaryText.trim().length > 0
      ) {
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
              ...(existingSummary
                ? existingSummary
                : {
                    paragraphId,
                    summary: fallbackSummary,
                    syncStatus: 'empty',
                  }),
              summary: existingSummary
                ? existingSummary.summary
                : fallbackSummary,
              status: 'generating',
              _prevSyncStatus: existingSummary?.syncStatus ?? 'empty',
              errorTarget: undefined,
              generationTarget: 'summary',
              generationId: undefined,
              streamingText: undefined,
              activityText: 'Preparing Agent task...',
            },
          },
        }
      })

      try {
        const generatedSummary = await requireAgentGenerator(
          agentGeneratorRef
        ).generateSummary({
          projectId,
          docId,
          paragraphId,
          paragraphText: text,
          language,
          sectionTitle,
          expectedVersion: existingSummary?.summaryVersion,
          currentSummaryText,
          signal: abortController.signal,
          onChunk: chunk => {
            setState(prev =>
              updateSummaryEntry(prev, summaryId, summary => ({
                ...summary,
                streamingText: (summary.streamingText ?? '') + chunk,
              }))
            )
          },
          onActivity: activityText => {
            setState(prev =>
              updateSummaryEntry(prev, summaryId, summary => ({
                ...summary,
                activityText,
              }))
            )
          },
        })
        if (abortController.signal.aborted) {
          return
        }

        setState(prev =>
          updateSummaryEntry(prev, summaryId, summary => ({
            ...summary,
            summary: generatedSummary.trim(),
            status: 'completed',
            syncStatus: 'synced',
            _prevSyncStatus: undefined,
            errorTarget: undefined,
            generationTarget: undefined,
            generationId: undefined,
            streamingText: undefined,
            activityText: undefined,
          }))
        )

        try {
          await refreshSummaries()
        } catch (refreshError) {
          console.error(
            'Failed to refresh summaries after generation:',
            refreshError
          )
        }
      } catch (error) {
        if ((error as Error).name === 'AbortError') {
          setState(prev =>
            updateSummaryEntry(prev, summaryId, summary => ({
              ...summary,
              status: summary.summary ? 'completed' : undefined,
              syncStatus: getRestoredSyncStatus(summary, 'empty'),
              _prevSyncStatus: undefined,
              errorTarget: undefined,
              generationTarget: undefined,
              generationId: undefined,
              streamingText: undefined,
              activityText: undefined,
            }))
          )
          return
        }

        console.error('Failed to generate summary with Agent task:', error)
        setState(prev => ({
          ...updateSummaryEntry(prev, summaryId, summary => ({
            ...summary,
            status: 'error',
            syncStatus: getRestoredSyncStatus(summary, 'empty'),
            errorTarget: 'summary',
            _prevSyncStatus: undefined,
            generationTarget: undefined,
            generationId: undefined,
            streamingText: undefined,
            activityText: undefined,
          })),
          error: error as FetchError,
        }))
      } finally {
        setState(prev => clearAbortController(prev, summaryId))
      }
    },
    [agentGeneratorRef, docId, projectId, refreshSummaries, setState, summaries]
  )

  const generateDocument = useCallback(
    async (
      paragraphId: string,
      summary: string,
      language: AgentLanguage,
      onChunk?: (chunk: string, isFirstChunk: boolean) => void,
      sectionTitle?: string
    ) => {
      const existingSummary = summaries[paragraphId]
      if (!existingSummary) return

      const abortController = new AbortController()

      setState(prev => {
        const nextState = setAbortController(prev, paragraphId, abortController)
        return updateSummaryEntry(nextState, paragraphId, existing => ({
          ...existing,
          status: 'generating',
          _prevSyncStatus: existing.syncStatus,
          errorTarget: undefined,
          generationTarget: 'document',
          generationId: undefined,
          activityText: 'Preparing Agent task...',
        }))
      })

      try {
        let fullContent = ''
        let isFirstChunk = true

        fullContent = await requireAgentGenerator(
          agentGeneratorRef
        ).generateDocument({
          projectId,
          docId,
          paragraphId,
          summary,
          language,
          sectionTitle,
          signal: abortController.signal,
          onActivity: activityText => {
            setState(prev =>
              updateSummaryEntry(prev, paragraphId, summ => ({
                ...summ,
                activityText,
              }))
            )
          },
          onChunk: chunk => {
            if (onChunk) {
              onChunk(chunk, isFirstChunk)
            }
            isFirstChunk = false
          },
        })

        if (abortController.signal.aborted) {
          return undefined
        }

        setState(prev => ({
          ...updateSummaryEntry(prev, paragraphId, existing => ({
            ...existing,
            status: 'completed',
            syncStatus: 'synced',
            errorTarget: undefined,
            generationTarget: undefined,
            generationId: undefined,
            streamingText: undefined,
            activityText: undefined,
          })),
          error: null,
        }))
        return fullContent
      } catch (error) {
        if ((error as Error).name === 'AbortError') {
          setState(prev =>
            updateSummaryEntry(prev, paragraphId, summ => ({
              ...summ,
              status: 'completed',
              syncStatus: getRestoredSyncStatus(summ, 'empty'),
              _prevSyncStatus: undefined,
              errorTarget: undefined,
              generationTarget: undefined,
              generationId: undefined,
              streamingText: undefined,
              activityText: undefined,
            }))
          )
          return undefined
        }

        console.error('Failed to generate document with Agent task:', error)
        setState(prev => ({
          ...updateSummaryEntry(prev, paragraphId, summ => ({
            ...summ,
            status: 'error',
            syncStatus: getRestoredSyncStatus(summ, 'empty'),
            errorTarget: 'document',
            _prevSyncStatus: undefined,
            generationTarget: undefined,
            generationId: undefined,
            streamingText: undefined,
            activityText: undefined,
          })),
          error: error as FetchError,
        }))
        return undefined
      } finally {
        setState(prev => clearAbortController(prev, paragraphId))
      }
    },
    [agentGeneratorRef, docId, projectId, setState, summaries]
  )

  const retry = useCallback(
    async (
      paragraphId: string,
      text: string,
      summaryLanguage: AgentLanguage,
      bodyLanguage: AgentLanguage,
      currentSummaryText?: string,
      force = false,
      onChunk?: (chunk: string, isFirstChunk: boolean) => void,
      sectionTitle?: string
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
          generationTarget: target,
          activityText: 'Preparing Agent task...',
        }))
      )

      if (target === 'document') {
        await generateDocument(
          paragraphId,
          summary.summary,
          bodyLanguage,
          onChunk,
          sectionTitle
        )
        return
      }

      await generateSummary({
        paragraphId,
        text,
        language: summaryLanguage,
        currentSummaryText: currentSummaryText || summary.summary,
        force: true,
      })
    },
    [generateDocument, generateSummary, setState, summaries]
  )

  const cancelGeneration = useCallback(
    (paragraphId: string) => {
      setState(prev => {
        const controller = prev.abortControllers[paragraphId]
        const summary = prev.summaries[paragraphId]

        if (controller) {
          controller.abort()
        }

        const nextState = clearAbortController(prev, paragraphId)
        return updateSummaryEntry(nextState, paragraphId, summary => ({
          ...summary,
          status: summary.summary ? 'completed' : undefined,
          syncStatus: getRestoredSyncStatus(summary, 'empty'),
          _prevSyncStatus: undefined,
          errorTarget: undefined,
          generationTarget: undefined,
          generationId: undefined,
          streamingText: undefined,
          activityText: undefined,
        }))
      })
    },
    [setState]
  )

  return {
    generateSummary,
    generateDocument,
    retry,
    cancelGeneration,
  }
}
