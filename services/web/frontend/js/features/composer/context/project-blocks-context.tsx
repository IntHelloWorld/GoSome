import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
} from 'react'
import { useProjectContext } from '@/shared/context/project-context'
import { useProjectStructureContext } from '@/features/block-structure'
import { useEditorOpenDocContext } from '@/features/ide-react/context/editor-open-doc-context'
import { deleteJSON, putJSON } from '@/infrastructure/fetch-json'
import type { ComposerBlock, ComposerDocument } from '../types/composer'
import type { ComposerMovePlan } from '../types/composer-move'
import {
  getComposerIdentityId,
  getComposerSourceIdentity,
} from '../types/composer'
import type { ComposerSummarySyncStatus } from '../types/composer-summary'
import { useProjectSummaries } from '../hooks/use-project-summaries'
import { useComposerSummaries } from '../hooks/use-composer-summaries'
import type { SummaryView } from '@/features/schema-panel/utils/project-block-views'
import {
  useComposerDocumentState,
  type BlockStats,
} from '../hooks/use-composer-document-state'
import { buildComposerDocument } from '../utils/build-composer-document'
import {
  isRenderableParagraphBlock,
  toSummaryView,
} from '@/features/schema-panel/utils/project-block-views'

interface ProjectBlocksContextValue {
  document: ComposerDocument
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
  applyOptimisticMove: (
    plan: ComposerMovePlan
  ) => {
    commit: () => void
    rollback: () => void
  }
  isBlockPendingMove: (block: ComposerBlock) => boolean
  isMoveProjectionActive: boolean
  markBlockTextUnsynced: (blockId: string) => Promise<void>
  generateSummary: (
    paragraphId: string,
    text: string,
    language: string,
    sectionTitle?: string,
    currentSummaryText?: string,
    force?: boolean
  ) => Promise<void>
  generateDocument: (
    paragraphId: string,
    summary: string,
    onChunk?: (chunk: string, isFirstChunk: boolean) => void
  ) => Promise<string | undefined>
  retrySummary: (
    paragraphId: string,
    text: string,
    currentSummaryText?: string,
    force?: boolean,
    onChunk?: (chunk: string, isFirstChunk: boolean) => void
  ) => Promise<void>
  cancelGeneration: (paragraphId: string) => void
  deleteSummary: (paragraphId: string) => Promise<void>
  deleteSummaryInDoc: (docId: string, paragraphId: string) => Promise<void>
  migrateSummariesToDoc: (
    sourceDocId: string,
    targetDocId: string,
    paragraphIds: string[]
  ) => Promise<void>
  saveParagraphSummary: (blockId: string, summary: string) => Promise<void>
  createSummary: (params: {
    paragraphId: string
    summary: string
    sectionTitle?: string
    sectionLevel?: number
    from: number
    to: number
  }) => Promise<void>
  createEmptySummary: (params: {
    paragraphId: string
    sectionTitle?: string
    sectionLevel?: number
    from: number
    to: number
    language?: string
  }) => Promise<void>
  setParagraphSyncStatus: (
    paragraphId: string,
    status: Extract<
      ComposerSummarySyncStatus,
      'synced' | 'summary_unsynced' | 'text_unsynced'
    >
  ) => Promise<void>
  updateParagraphHash: (paragraphId: string, hash: string) => void
  stats: BlockStats
  loading: boolean
  error: Error | null
  reloadSummaries: () => Promise<void>
}

const ProjectBlocksContext = createContext<ProjectBlocksContextValue | null>(null)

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
  const { extractions, loading: extractionsLoading } = useProjectStructureContext()
  const summaryDocId = currentDocumentId
  const {
    docId: activeSummaryDocId,
    actions: summaryActions,
    summaries: localSummaries,
  } = useComposerSummaries(summaryDocId)
  const {
    summaries: apiSummaries,
    loading: summariesLoading,
    error,
    refetch,
  } = useProjectSummaries()

  const summaries = useMemo(() => {
    const contextValues = Object.values(localSummaries)
    if (!activeSummaryDocId || contextValues.length === 0) {
      return apiSummaries
    }

    if (!contextValues.every(summary => summary.docId === activeSummaryDocId)) {
      return apiSummaries
    }

    const otherDocSummaries = apiSummaries.filter(
      summary => summary.docId !== activeSummaryDocId
    )

    return [...otherDocSummaries, ...contextValues]
  }, [activeSummaryDocId, apiSummaries, localSummaries])

  const baseDocument = useMemo(
    () =>
      buildComposerDocument({
        projectId,
        extractions,
        summaries,
      }),
    [extractions, projectId, summaries]
  )

  const {
    document: runtimeDocument,
    getOrderedChildren,
    updateBlock,
    applyOptimisticMove,
    clearBlockPatch,
    isBlockPendingMove,
    isMoveProjectionActive,
    stats,
  } =
    useComposerDocumentState(baseDocument)
  const document = runtimeDocument ?? baseDocument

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
      return blockId ? document.blocks[blockId] ?? null : null
    },
    [document.blocks, indexByParagraphId]
  )

  const getSummaryByParagraphId = useCallback(
    (paragraphId: string) => {
      const block = getBlockByParagraphId(paragraphId)
      return block && isRenderableParagraphBlock(block) ? toSummaryView(block) : undefined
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

  const persistedUnsyncedRef = useRef(new Set<string>())

  const markParagraphTextUnsynced = useCallback(
    async (paragraphId: string) => {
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

      if (block.summary.status === 'generating' || block.summary.status === 'error') {
        return
      }

      if (block.syncStatus !== 'text_unsynced') {
        updateBlock(block.id, { syncStatus: 'text_unsynced' })
      }

      summaryActions.updateSyncStatus(paragraphId, 'text_unsynced')

      const summary = localSummaries[paragraphId]
      if (
        summary &&
        summary.syncStatus !== 'text_unsynced' &&
        !persistedUnsyncedRef.current.has(paragraphId)
      ) {
        persistedUnsyncedRef.current.add(paragraphId)
        try {
          await summaryActions.setSyncStatus(paragraphId, 'text_unsynced')
        } finally {
          persistedUnsyncedRef.current.delete(paragraphId)
        }
      }
    },
    [getBlockByParagraphId, summaryActions, localSummaries, updateBlock]
  )

  const markBlockTextUnsynced = useCallback(
    async (blockId: string) => {
      const block = document.blocks[blockId]
      const paragraphId = block ? getComposerIdentityId(block, 'paragraph') : null
      if (!paragraphId) {
        return
      }
      await markParagraphTextUnsynced(paragraphId)
    },
    [document.blocks, markParagraphTextUnsynced]
  )

  const saveParagraphSummary = useCallback(
    async (blockId: string, nextSummary: string) => {
      const block = document.blocks[blockId]
      if (!block || block.type !== 'paragraph') {
        throw new Error('Only paragraph summaries can be edited in Composer.')
      }

      const sourceLink = block.sourceLinks[0] ?? null
      const summaryId = getComposerSourceIdentity(block)?.id ?? null
      const docId = sourceLink?.docId ?? block.docId ?? null
      if (!docId || !summaryId) {
        throw new Error('This paragraph has no summary identity to update.')
      }
      const trimmedSummary = nextSummary.trim()

      if (docId === currentDocumentId) {
        const existingSummary = localSummaries[summaryId]
        if (existingSummary) {
          await summaryActions.updateSummary({
            summaryId,
            summary: trimmedSummary,
            sectionTitle: block.sectionTitle,
            sectionLevel: block.sectionLevel,
            from: sourceLink.from,
            to: sourceLink.to,
            syncStatus: 'summary_unsynced',
          })
        } else {
          await summaryActions.createSummary({
            paragraphId: summaryId,
            summary: trimmedSummary,
            sectionTitle: block.sectionTitle,
            sectionLevel: block.sectionLevel,
            from: sourceLink.from ?? 0,
            to: sourceLink.to ?? 0,
            syncStatus: 'summary_unsynced',
          })
        }

        await summaryActions.setSyncStatus(summaryId, 'summary_unsynced')
        clearBlockPatch(blockId)
        return
      } else {
        await putJSON(`/project/${projectId}/docs/${docId}/summaries/${summaryId}`, {
          body: {
            summary: trimmedSummary,
            sectionTitle: block.sectionTitle,
            sectionLevel: block.sectionLevel,
            from: sourceLink.from ?? 0,
            to: sourceLink.to ?? 0,
            language: 'en',
            syncStatus: 'summary_unsynced',
          },
        })

        await putJSON(`/project/${projectId}/docs/${docId}/summaries/${summaryId}/sync-status`, {
          body: {
            syncStatus: 'summary_unsynced',
          },
        })

      }

      updateBlock(blockId, {
        summary: {
          ...block.summary,
          text: trimmedSummary,
          hasRecord: true,
          status: 'completed',
        },
        syncStatus: 'summary_unsynced',
      } as Partial<ComposerBlock>)
    },
    [
      clearBlockPatch,
      currentDocumentId,
      document.blocks,
      projectId,
      summaryActions,
      localSummaries,
      updateBlock,
    ]
  )

  const generateSummary = useCallback(
    async (params: {
      paragraphId: string
      text: string
      language: string
      sectionTitle?: string
      currentSummaryText?: string
      force?: boolean
    }) => {
      await summaryActions.generateSummary(params)

      await summaryActions.setSyncStatus(params.paragraphId, 'synced')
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
      onChunk?: (chunk: string, isFirstChunk: boolean) => void
    ) => {
      const result = await summaryActions.generateDocument(
        paragraphId,
        summary,
        onChunk
      )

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
      currentSummaryText?: string,
      force?: boolean,
      onChunk?: (chunk: string, isFirstChunk: boolean) => void
    ) => {
      await summaryActions.retry(
        paragraphId,
        text,
        currentSummaryText,
        force,
        onChunk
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
    },
    [summaryActions]
  )

  const deleteSummaryInDoc = useCallback(
    async (docId: string, paragraphId: string) => {
      if (docId === activeSummaryDocId) {
        await summaryActions.deleteSummary(paragraphId)
        return
      }

      await deleteJSON(`/project/${projectId}/docs/${docId}/summaries/${paragraphId}`)
    },
    [activeSummaryDocId, projectId, summaryActions]
  )

  const migrateSummariesToDoc = useCallback(
    async (sourceDocId: string, targetDocId: string, paragraphIds: string[]) => {
      if (sourceDocId === targetDocId || paragraphIds.length === 0) {
        return
      }

      const paragraphIdSet = new Set(paragraphIds)
      const summariesToMigrate = summaries.filter(
        summary =>
          summary.docId === sourceDocId &&
          paragraphIdSet.has(summary.paragraphId)
      )

      if (summariesToMigrate.length === 0) {
        return
      }

      await Promise.all(
        summariesToMigrate.map(async summary => {
          await putJSON(
            `/project/${projectId}/docs/${targetDocId}/summaries/${summary.paragraphId}`,
            {
              body: {
                summary: summary.summary,
                sectionTitle: summary.sectionTitle,
                sectionLevel: summary.sectionLevel,
                from: summary.from,
                to: summary.to,
                language: summary.language,
                syncStatus: summary.syncStatus,
              },
            }
          )
          await deleteJSON(
            `/project/${projectId}/docs/${sourceDocId}/summaries/${summary.paragraphId}`
          )
        })
      )

      if (
        activeSummaryDocId === sourceDocId ||
        activeSummaryDocId === targetDocId
      ) {
        await summaryActions.refreshSummaries()
      }
    },
    [activeSummaryDocId, projectId, summaries, summaryActions]
  )

  const createSummary = useCallback(
    async (params: {
      paragraphId: string
      summary: string
      sectionTitle?: string
      sectionLevel?: number
      from: number
      to: number
    }) => {
      await summaryActions.createSummary(params)
    },
    [summaryActions]
  )

  const createEmptySummary = useCallback(
    async (params: {
      paragraphId: string
      sectionTitle?: string
      sectionLevel?: number
      from: number
      to: number
      language?: string
    }) => {
      await summaryActions.createEmptySummary(params)
    },
    [summaryActions]
  )

  const updateParagraphHash = useCallback(
    (paragraphId: string, hash: string) => {
      summaryActions.updateParagraphHash(paragraphId, hash)
    },
    [summaryActions]
  )

  const setParagraphSyncStatus = useCallback(
    async (
      paragraphId: string,
      status: Extract<
        ComposerSummarySyncStatus,
        'synced' | 'summary_unsynced' | 'text_unsynced'
      >
    ) => {
      const block = getBlockByParagraphId(paragraphId)
      if (status === 'text_unsynced' && block && !hasBlockSourceContent(block)) {
        return
      }

      if (block && 'syncStatus' in block) {
        updateBlock(block.id, { syncStatus: status })
      }

      await summaryActions.setSyncStatus(paragraphId, status)
      if (block && 'syncStatus' in block) {
        clearBlockPatch(block.id)
      }
    },
    [clearBlockPatch, getBlockByParagraphId, summaryActions, updateBlock]
  )

  const value = useMemo<ProjectBlocksContextValue>(
    () => ({
      document,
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
      applyOptimisticMove,
      clearBlockPatch,
      isBlockPendingMove,
      isMoveProjectionActive,
      markBlockTextUnsynced,
      generateSummary,
      generateDocument,
      retrySummary,
      cancelGeneration,
      deleteSummary,
      deleteSummaryInDoc,
      migrateSummariesToDoc,
      saveParagraphSummary,
      createSummary,
      createEmptySummary,
      setParagraphSyncStatus,
      updateParagraphHash,
      stats,
      loading: extractionsLoading || summariesLoading,
      error,
      reloadSummaries: refetch,
    }),
    [
      document,
      indexByParagraphId,
      indexByDocId,
      getSummaryByParagraphId,
      getAllSummaries,
      getOrderedChildren,
      getBlocksByDoc,
      getBlockByParagraphId,
      updateBlock,
      applyOptimisticMove,
      clearBlockPatch,
      isBlockPendingMove,
      isMoveProjectionActive,
      markBlockTextUnsynced,
      generateSummary,
      generateDocument,
      retrySummary,
      cancelGeneration,
      deleteSummary,
      deleteSummaryInDoc,
      migrateSummariesToDoc,
      saveParagraphSummary,
      createSummary,
      createEmptySummary,
      setParagraphSyncStatus,
      updateParagraphHash,
      stats,
      extractionsLoading,
      summariesLoading,
      error,
      refetch,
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
    throw new Error('useProjectBlocks must be used within ProjectBlocksProvider')
  }

  return context
}
