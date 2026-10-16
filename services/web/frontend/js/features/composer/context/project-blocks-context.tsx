import React, {
  createContext,
  useEffect,
  useCallback,
  useContext,
  useMemo,
  useRef,
} from 'react'
import { useProjectContext } from '@/shared/context/project-context'
import { useProjectStructureContext } from '@/features/block-structure'
import type { DocExtraction } from '@/features/block-structure'
import { useEditorOpenDocContext } from '@/features/ide-react/context/editor-open-doc-context'
import { deleteJSON } from '@/infrastructure/fetch-json'
import {
  COMPOSER_BLOCK_TYPE,
  type ComposerBlock,
  type ComposerDocument,
  getComposerIdentityId,
  getComposerSourceIdentity,
} from '../types/composer'
import type {
  ComposerSummaryDto,
  ComposerSummarySyncStatus,
} from '../types/composer-summary'
import { useProjectSummaries } from '../hooks/use-project-summaries'
import { useComposerSummaries } from '../hooks/use-composer-summaries'
import { saveSummary } from '../hooks/composer-summaries-client'
import type { ComposerHistoryOrigin } from '../types/history-origin'
import type { SummaryView } from '@/features/schema-panel/utils/project-block-views'
import {
  useComposerDocumentState,
  type BlockStats,
} from '../hooks/use-composer-document-state'
import { buildComposerDocument } from '../utils/build-composer-document'
import {
  COMPOSER_SUMMARIES_REFRESH_EVENT,
  dispatchComposerSummaryDeleted,
  isComposerSummariesRefreshEvent,
} from '../utils/composer-summary-events'
import {
  isRenderableParagraphBlock,
  toSummaryView,
} from '@/features/schema-panel/utils/project-block-views'
import type { AgentLanguage } from '@/features/agent/settings/agent-settings'
import type { ComposerSummaryAgentGenerator } from '../hooks/use-composer-summary-generation'

interface ProjectBlocksContextValue {
  document: ComposerDocument
  buildDocumentFromExtractions: (
    extractions: DocExtraction[]
  ) => ComposerDocument
  blocksById: Record<string, ComposerBlock>
  rootIds: string[]
  indexByParagraphId: Map<string, string>
  indexByDocId: Map<string, string[]>
  getSummaryByParagraphId: (paragraphId: string) => SummaryView | undefined
  getAllSummaries: () => SummaryView[]
  getOrderedChildren: (blockId: string) => ComposerBlock[]
  getBlocksByDoc: (docId: string) => ComposerBlock[]
  getBlockByParagraphId: (paragraphId: string) => ComposerBlock | null
  updateBlock: (id: string, patch: Partial<ComposerBlock>) => void
  clearBlockPatch: (
    id: string,
    keys?: Array<keyof ComposerBlock | 'summary'>
  ) => void
  markBlockSummaryStale: (
    blockId: string,
    options?: { origin?: ComposerHistoryOrigin }
  ) => Promise<void>
  generateSummary: (params: {
    paragraphId: string
    text: string
    language: AgentLanguage
    sectionTitle?: string
    currentSummaryText?: string
    force?: boolean
  }) => Promise<void>
  generateDocument: (
    paragraphId: string,
    summary: string,
    language: AgentLanguage,
    onChunk?: (chunk: string, isFirstChunk: boolean) => void,
    sectionTitle?: string
  ) => Promise<string | undefined>
  retrySummary: (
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
  deleteSummary: (paragraphId: string) => Promise<void>
  deleteSummaryInDoc: (
    docId: string,
    paragraphId: string,
    options?: { origin?: ComposerHistoryOrigin }
  ) => Promise<void>
  migrateSummariesToDoc: (
    sourceDocId: string,
    targetDocId: string,
    paragraphIds: string[],
    options?: { origin?: ComposerHistoryOrigin }
  ) => Promise<void>
  saveParagraphSummary: (
    blockId: string,
    summary: string,
    options?: {
      origin?: ComposerHistoryOrigin
      baseSummary?: string
      syncStatus?: ComposerSummarySyncStatus
      expectedVersion?: number
    }
  ) => Promise<ComposerSummaryDto>
  saveParagraphSummaryForBlock: (
    block: ComposerBlock,
    summary: string,
    options?: {
      origin?: ComposerHistoryOrigin
      baseSummary?: string
      syncStatus?: ComposerSummarySyncStatus
      expectedVersion?: number
    }
  ) => Promise<ComposerSummaryDto>
  createSummary: (params: {
    docId?: string
    paragraphId: string
    summary: string
    syncStatus?: Exclude<ComposerSummarySyncStatus, 'empty'>
    origin?: ComposerHistoryOrigin
  }) => Promise<void>
  createEmptySummary: (params: { paragraphId: string }) => Promise<void>
  setParagraphSyncStatus: (
    paragraphId: string,
    status: Extract<
      ComposerSummarySyncStatus,
      'synced' | 'source_stale' | 'summary_stale'
    >,
    options?: { origin?: ComposerHistoryOrigin }
  ) => Promise<ComposerSummaryDto | undefined>
  setAutomaticSummaryOrigin: (origin: ComposerHistoryOrigin | null) => void
  stats: BlockStats
  loading: boolean
  error: Error | null
  reloadSummaries: () => Promise<void>
  registerSummaryAgentGenerator: (
    generator: ComposerSummaryAgentGenerator | null
  ) => void
}

const ProjectBlocksContext = createContext<ProjectBlocksContextValue | null>(
  null
)

function hasBlockSourceContent(block: ComposerBlock) {
  return (block.content ?? '').trim().length > 0
}

function getBlockSourceRenderKey(block: ComposerBlock) {
  const identity = getComposerSourceIdentity(block)
  if (!identity) {
    return `${block.type}:${block.id}`
  }

  return `${block.type}:${identity.kind}:${identity.id}`
}

export const ProjectBlocksProvider: React.FC<{
  children: React.ReactNode
}> = ({ children }) => {
  const { projectId } = useProjectContext()
  const { currentDocumentId } = useEditorOpenDocContext()
  const summaryAgentGeneratorRef =
    useRef<ComposerSummaryAgentGenerator | null>(null)
  const {
    extractions,
    loading: extractionsLoading,
    refetch: refetchProjectStructure,
    invalidateLiveExtraction,
  } = useProjectStructureContext()
  const summaryDocId = currentDocumentId
  const {
    docId: activeSummaryDocId,
    actions: summaryActions,
    summaries: localSummaries,
  } = useComposerSummaries(summaryDocId, summaryAgentGeneratorRef)
  const {
    summaries: apiSummaries,
    loading: summariesLoading,
    error,
    refetch,
  } = useProjectSummaries()

  const summaries = useMemo(() => {
    const contextValues = Object.values(localSummaries)
    if (contextValues.length === 0) {
      return apiSummaries
    }

    const localSummaryParagraphIds = new Set(
      contextValues.map(summary => summary.paragraphId)
    )

    return [
      ...apiSummaries.filter(
        summary => !localSummaryParagraphIds.has(summary.paragraphId)
      ),
      ...contextValues,
    ]
  }, [apiSummaries, localSummaries])

  const baseDocument = useMemo(
    () =>
      buildComposerDocument({
        projectId,
        extractions,
        summaries,
      }),
    [extractions, projectId, summaries]
  )
  const buildDocumentFromExtractions = useCallback(
    (nextExtractions: DocExtraction[]) =>
      buildComposerDocument({
        projectId,
        extractions: nextExtractions,
        summaries,
      }),
    [projectId, summaries]
  )

  const {
    document: runtimeDocument,
    getOrderedChildren,
    updateBlock,
    clearBlockPatch,
    resetPatches,
    stats,
  } = useComposerDocumentState(baseDocument)
  const document = runtimeDocument ?? baseDocument

  useEffect(() => {
    const handleSummariesRefresh = (event: Event) => {
      if (!isComposerSummariesRefreshEvent(event)) {
        return
      }

      if (
        event.detail.projectId !== projectId ||
        !event.detail.resetComposerState
      ) {
        return
      }

      resetPatches()
      invalidateLiveExtraction()
      void refetchProjectStructure(undefined, { fresh: true })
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
  }, [
    invalidateLiveExtraction,
    projectId,
    refetchProjectStructure,
    resetPatches,
  ])

  const indexByParagraphId = useMemo(() => {
    const index = new Map<string, string>()

    for (const block of Object.values(document.blocks)) {
      const paragraphIdentityId = getComposerIdentityId(block, 'paragraph')
      if (paragraphIdentityId) {
        index.set(paragraphIdentityId, block.id)
      }
    }

    return index
  }, [document.blocks])

  const indexByDocId = useMemo(() => {
    const index = new Map<string, string[]>()

    for (const block of Object.values(document.blocks)) {
      if (!block.docId) {
        continue
      }

      const ids = index.get(block.docId)
      if (ids) {
        ids.push(block.id)
      } else {
        index.set(block.docId, [block.id])
      }
    }

    return index
  }, [document.blocks])

  const getBlocksByDoc = useCallback(
    (docId: string) => {
      const seenSourceKeys = new Set<string>()

      return (indexByDocId.get(docId) ?? [])
        .map(blockId => document.blocks[blockId])
        .filter(Boolean)
        .filter(block => {
          const sourceKey = getBlockSourceRenderKey(block)
          if (seenSourceKeys.has(sourceKey)) {
            return false
          }

          seenSourceKeys.add(sourceKey)
          return true
        })
        .sort((left, right) => {
          const leftFrom = left.from ?? Number.MAX_SAFE_INTEGER
          const rightFrom = right.from ?? Number.MAX_SAFE_INTEGER

          if (leftFrom !== rightFrom) {
            return leftFrom - rightFrom
          }

          return left.order - right.order
        })
    },
    [document.blocks, indexByDocId]
  )

  const getBlockByParagraphId = useCallback(
    (paragraphId: string) => {
      const blockId = indexByParagraphId.get(paragraphId)
      return blockId ? (document.blocks[blockId] ?? null) : null
    },
    [document.blocks, indexByParagraphId]
  )

  const getSummaryByParagraphId = useCallback(
    (paragraphId: string) => {
      const block = getBlockByParagraphId(paragraphId)
      return block && isRenderableParagraphBlock(block)
        ? toSummaryView(block)
        : undefined
    },
    [getBlockByParagraphId]
  )

  const getAllSummaries = useCallback(
    () =>
      Object.values(document.blocks)
        .filter(isRenderableParagraphBlock)
        .map(block => toSummaryView(block))
        .filter((summary): summary is SummaryView => !!summary),
    [document.blocks]
  )

  const persistedSummaryStaleRef = useRef(new Set<string>())
  const automaticSummaryOriginRef = useRef<ComposerHistoryOrigin | null>(null)

  const markParagraphSummaryStale = useCallback(
    async (
      paragraphId: string,
      options: { origin?: ComposerHistoryOrigin } = {}
    ) => {
      const block = getBlockByParagraphId(paragraphId)
      if (!block || !('syncStatus' in block)) {
        return
      }

      if (block.syncStatus === 'empty') {
        return
      }

      if (!hasBlockSourceContent(block)) {
        return
      }

      if (
        block.summary.status === 'generating' ||
        block.summary.status === 'error'
      ) {
        return
      }

      if (block.syncStatus !== 'summary_stale') {
        updateBlock(block.id, { syncStatus: 'summary_stale' })
      }

      summaryActions.updateSyncStatus(paragraphId, 'summary_stale')

      const summary = localSummaries[paragraphId]
      if (
        summary &&
        summary.syncStatus !== 'summary_stale' &&
        !persistedSummaryStaleRef.current.has(paragraphId)
      ) {
        persistedSummaryStaleRef.current.add(paragraphId)
        try {
          const origin = options.origin ?? automaticSummaryOriginRef.current
          await summaryActions.setSyncStatus(paragraphId, 'summary_stale', {
            ...(origin ? { origin } : {}),
          })
        } finally {
          persistedSummaryStaleRef.current.delete(paragraphId)
        }
      }
    },
    [getBlockByParagraphId, summaryActions, localSummaries, updateBlock]
  )

  const markBlockSummaryStale = useCallback(
    async (
      blockId: string,
      options: { origin?: ComposerHistoryOrigin } = {}
    ) => {
      const block = document.blocks[blockId]
      const paragraphId = block
        ? getComposerIdentityId(block, 'paragraph')
        : null
      if (!paragraphId) {
        return
      }
      await markParagraphSummaryStale(paragraphId, options)
    },
    [document.blocks, markParagraphSummaryStale]
  )

  const saveParagraphSummaryForBlock = useCallback(
    async (
      block: ComposerBlock,
      nextSummary: string,
      options: {
        origin?: ComposerHistoryOrigin
        baseSummary?: string
        syncStatus?: ComposerSummarySyncStatus
        expectedVersion?: number
      } = {}
    ) => {
      if (!block || block.type !== COMPOSER_BLOCK_TYPE.PARAGRAPH) {
        throw new Error('Only paragraph summaries can be edited in Composer.')
      }

      const sourceLink = block.sourceLinks[0] ?? null
      const summaryId = getComposerSourceIdentity(block)?.id ?? null
      const docId = sourceLink?.docId ?? block.docId ?? null
      if (!docId || !summaryId) {
        throw new Error('This paragraph has no summary identity to update.')
      }
      const trimmedSummary = nextSummary.trim()
      const syncStatus = options.syncStatus ?? 'source_stale'

      const savedSummary = await saveSummary(projectId, docId, summaryId, {
        summary: trimmedSummary,
        ...(options.baseSummary !== undefined
          ? { baseSummary: options.baseSummary }
          : {}),
        syncStatus,
        expectedVersion:
          options.expectedVersion ?? block.summary.summaryVersion,
        ...(options.origin ? { origin: options.origin } : {}),
      })

      if (docId === activeSummaryDocId) {
        summaryActions.upsertLocalSummary(summaryId, savedSummary, syncStatus)
        clearBlockPatch(block.id)
        return savedSummary
      }

      updateBlock(block.id, {
        summary: {
          ...block.summary,
          text: trimmedSummary,
          hasRecord: true,
          status: 'completed',
          summaryVersion: savedSummary.summaryVersion,
        },
        syncStatus,
      } as Partial<ComposerBlock>)
      return savedSummary
    },
    [
      activeSummaryDocId,
      clearBlockPatch,
      projectId,
      summaryActions,
      updateBlock,
    ]
  )

  const saveParagraphSummary = useCallback(
    async (
      blockId: string,
      nextSummary: string,
      options: {
        origin?: ComposerHistoryOrigin
        baseSummary?: string
        syncStatus?: ComposerSummarySyncStatus
        expectedVersion?: number
      } = {}
    ) => {
      const block = document.blocks[blockId]
      return await saveParagraphSummaryForBlock(block, nextSummary, options)
    },
    [document.blocks, saveParagraphSummaryForBlock]
  )

  const generateSummary = useCallback(
    async (params: {
      paragraphId: string
      text: string
      language: AgentLanguage
      sectionTitle?: string
      currentSummaryText?: string
      force?: boolean
    }) => {
      await summaryActions.generateSummary(params)

      const block = getBlockByParagraphId(params.paragraphId)
      if (block && 'syncStatus' in block) {
        clearBlockPatch(block.id)
      }
    },
    [clearBlockPatch, getBlockByParagraphId, summaryActions]
  )

  const generateDocument = useCallback(
    async (
      paragraphId: string,
      summary: string,
      language: AgentLanguage,
      onChunk?: (chunk: string, isFirstChunk: boolean) => void,
      sectionTitle?: string
    ) => {
      const result = await summaryActions.generateDocument(
        paragraphId,
        summary,
        language,
        onChunk,
        sectionTitle
      )

      if (result === undefined) {
        return result
      }

      await summaryActions.setSyncStatus(paragraphId, 'synced')
      const block = getBlockByParagraphId(paragraphId)
      if (block && 'syncStatus' in block) {
        clearBlockPatch(block.id)
      }

      return result
    },
    [clearBlockPatch, getBlockByParagraphId, summaryActions]
  )

  const retrySummary = useCallback(
    async (
      paragraphId: string,
      text: string,
      summaryLanguage: AgentLanguage,
      bodyLanguage: AgentLanguage,
      currentSummaryText?: string,
      force?: boolean,
      onChunk?: (chunk: string, isFirstChunk: boolean) => void,
      sectionTitle?: string
    ) => {
      await summaryActions.retry(
        paragraphId,
        text,
        summaryLanguage,
        bodyLanguage,
        currentSummaryText,
        force,
        onChunk,
        sectionTitle
      )
    },
    [summaryActions]
  )

  const cancelGeneration = useCallback(
    (paragraphId: string) => {
      summaryActions.cancelGeneration(paragraphId)
    },
    [summaryActions]
  )

  const deleteSummary = useCallback(
    async (paragraphId: string) => {
      await summaryActions.deleteSummary(paragraphId)
      if (activeSummaryDocId) {
        dispatchComposerSummaryDeleted({
          projectId,
          docId: activeSummaryDocId,
          paragraphId,
        })
      }
    },
    [activeSummaryDocId, projectId, summaryActions]
  )

  const deleteSummaryInDoc = useCallback(
    async (
      docId: string,
      paragraphId: string,
      options: { origin?: ComposerHistoryOrigin } = {}
    ) => {
      if (docId === activeSummaryDocId) {
        await summaryActions.deleteSummary(paragraphId, {
          origin: options.origin,
        })
        dispatchComposerSummaryDeleted({ projectId, docId, paragraphId })
        return
      }

      await deleteJSON(
        `/project/${projectId}/docs/${docId}/summaries/${paragraphId}`,
        {
          body: {
            ...(options.origin ? { origin: options.origin } : {}),
          },
        }
      )
      dispatchComposerSummaryDeleted({ projectId, docId, paragraphId })
    },
    [activeSummaryDocId, projectId, summaryActions]
  )

  const migrateSummariesToDoc = useCallback(
    async (
      sourceDocId: string,
      targetDocId: string,
      paragraphIds: string[],
      options: { origin?: ComposerHistoryOrigin } = {}
    ) => {
      void sourceDocId
      void targetDocId
      void paragraphIds
      void options
    },
    []
  )

  const createSummary = useCallback(
    async (params: {
      docId?: string
      paragraphId: string
      summary: string
      syncStatus?: Exclude<ComposerSummarySyncStatus, 'empty'>
      origin?: ComposerHistoryOrigin
    }) => {
      if (params.docId && params.docId !== activeSummaryDocId) {
        await saveSummary(projectId, params.docId, params.paragraphId, {
          summary: params.summary,
          syncStatus: params.syncStatus ?? 'source_stale',
          ...(params.origin ? { origin: params.origin } : {}),
        })
        return
      }

      await summaryActions.createSummary(params)
    },
    [activeSummaryDocId, projectId, summaryActions]
  )

  const createEmptySummary = useCallback(
    async (params: { paragraphId: string }) => {
      await summaryActions.createEmptySummary(params)
    },
    [summaryActions]
  )

  const setAutomaticSummaryOrigin = useCallback(
    (origin: ComposerHistoryOrigin | null) => {
      automaticSummaryOriginRef.current = origin
    },
    []
  )

  const registerSummaryAgentGenerator = useCallback(
    (generator: ComposerSummaryAgentGenerator | null) => {
      summaryAgentGeneratorRef.current = generator
    },
    []
  )

  const setParagraphSyncStatus = useCallback(
    async (
      paragraphId: string,
      status: Extract<
        ComposerSummarySyncStatus,
        'synced' | 'source_stale' | 'summary_stale'
      >,
      options: { origin?: ComposerHistoryOrigin } = {}
    ) => {
      const block = getBlockByParagraphId(paragraphId)
      if (
        status === 'summary_stale' &&
        block &&
        !hasBlockSourceContent(block)
      ) {
        return
      }

      if (block && 'syncStatus' in block) {
        updateBlock(block.id, { syncStatus: status })
      }

      const savedSummary = await summaryActions.setSyncStatus(
        paragraphId,
        status,
        {
          origin: options.origin,
        }
      )
      if (block && 'syncStatus' in block) {
        if (savedSummary) {
          updateBlock(block.id, {
            summary: {
              ...block.summary,
              summaryVersion: savedSummary.summaryVersion,
            },
          })
        }
        clearBlockPatch(block.id)
      }
      return savedSummary
    },
    [clearBlockPatch, getBlockByParagraphId, summaryActions, updateBlock]
  )

  const value = useMemo<ProjectBlocksContextValue>(
    () => ({
      document,
      buildDocumentFromExtractions,
      blocksById: document.blocks,
      rootIds: document.blocks[document.rootId]?.childIds ?? [],
      indexByParagraphId,
      indexByDocId,
      getSummaryByParagraphId,
      getAllSummaries,
      getOrderedChildren,
      getBlocksByDoc,
      getBlockByParagraphId,
      updateBlock,
      clearBlockPatch,
      markBlockSummaryStale,
      generateSummary,
      generateDocument,
      retrySummary,
      cancelGeneration,
      deleteSummary,
      deleteSummaryInDoc,
      migrateSummariesToDoc,
      saveParagraphSummary,
      saveParagraphSummaryForBlock,
      createSummary,
      createEmptySummary,
      setParagraphSyncStatus,
      setAutomaticSummaryOrigin,
      stats,
      loading: extractionsLoading || summariesLoading,
      error,
      reloadSummaries: refetch,
      registerSummaryAgentGenerator,
    }),
    [
      document,
      buildDocumentFromExtractions,
      indexByParagraphId,
      indexByDocId,
      getSummaryByParagraphId,
      getAllSummaries,
      getOrderedChildren,
      getBlocksByDoc,
      getBlockByParagraphId,
      updateBlock,
      clearBlockPatch,
      markBlockSummaryStale,
      generateSummary,
      generateDocument,
      retrySummary,
      cancelGeneration,
      deleteSummary,
      deleteSummaryInDoc,
      migrateSummariesToDoc,
      saveParagraphSummary,
      saveParagraphSummaryForBlock,
      createSummary,
      createEmptySummary,
      setParagraphSyncStatus,
      setAutomaticSummaryOrigin,
      stats,
      extractionsLoading,
      summariesLoading,
      error,
      refetch,
      registerSummaryAgentGenerator,
    ]
  )

  return (
    <ProjectBlocksContext.Provider value={value}>
      {children}
    </ProjectBlocksContext.Provider>
  )
}

export function useProjectBlocks() {
  const context = useContext(ProjectBlocksContext)

  if (!context) {
    throw new Error(
      'useProjectBlocks must be used within ProjectBlocksProvider'
    )
  }

  return context
}
