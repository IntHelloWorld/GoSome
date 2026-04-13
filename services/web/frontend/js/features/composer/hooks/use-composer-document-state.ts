import { useCallback, useMemo, useState } from 'react'
import type {
  ComposerBlock,
  ComposerDocument,
} from '../types/composer'
import type { ComposerSyncStatus } from '../types/composer'

export interface BlockStats {
  total: number
  synced: number
  textUnsynced: number
  summaryUnsynced: number
  empty: number
  generating: number
  errored: number
}

export interface ComposerDocumentState {
  document: ComposerDocument | null
  getOrderedChildren: (blockId: string) => ComposerBlock[]
  updateBlock: (id: string, patch: Partial<ComposerBlock>) => void
  clearBlockPatch: (
    id: string,
    keys?: Array<keyof ComposerBlock | 'summary'>
  ) => void
  stats: BlockStats
}

const EMPTY_STATS: BlockStats = {
  total: 0,
  synced: 0,
  textUnsynced: 0,
  summaryUnsynced: 0,
  empty: 0,
  generating: 0,
  errored: 0,
}

function hasStatus(
  block: ComposerBlock
): block is ComposerBlock & { syncStatus: ComposerSyncStatus } {
  return 'syncStatus' in block
}

function mergeBlockPatch(
  block: ComposerBlock,
  patch: Partial<ComposerBlock>
): ComposerBlock {
  const merged = {
    ...block,
    ...patch,
    summary:
      patch.summary || block.summary
        ? {
            ...(block.summary || {}),
            ...(patch.summary || {}),
          }
        : undefined,
  } as ComposerBlock

  return merged
}

function computeStats(doc: ComposerDocument): BlockStats {
  const stats = { ...EMPTY_STATS }
  for (const block of Object.values(doc.blocks)) {
    if (!hasStatus(block)) continue
    stats.total++
    switch (block.syncStatus) {
      case 'synced':
        stats.synced++
        break
      case 'text_unsynced':
        stats.textUnsynced++
        break
      case 'summary_unsynced':
        stats.summaryUnsynced++
        break
      case 'empty':
        stats.empty++
        break
    }

    if (block.summary.status === 'generating') {
      stats.generating++
    }

    if (block.summary.status === 'error') {
      stats.errored++
    }
  }
  return stats
}

export function useComposerDocumentState(
  baseDocument: ComposerDocument | null
): ComposerDocumentState {
  const [patches, setPatches] = useState<Record<string, Partial<ComposerBlock>>>(
    {}
  )

  const document = useMemo<ComposerDocument | null>(() => {
    if (!baseDocument) return null
    if (Object.keys(patches).length === 0) return baseDocument

    const blocks = { ...baseDocument.blocks }
    for (const [id, patch] of Object.entries(patches)) {
      if (blocks[id]) {
        blocks[id] = mergeBlockPatch(blocks[id], patch)
      }
    }

    return { ...baseDocument, blocks }
  }, [baseDocument, patches])

  const getOrderedChildren = useCallback(
    (blockId: string): ComposerBlock[] => {
      if (!document) return []
      const parent = document.blocks[blockId]
      if (!parent) return []
      return parent.childIds
        .map(id => document.blocks[id])
        .filter(Boolean)
        .sort((a, b) => a.order - b.order)
    },
    [document]
  )

  const updateBlock = useCallback((id: string, patch: Partial<ComposerBlock>) => {
    setPatches(prev => ({
      ...prev,
      [id]: { ...(prev[id] || {}), ...patch },
    }))
  }, [])

  const clearBlockPatch = useCallback((
    id: string,
    keys?: Array<keyof ComposerBlock | 'summary'>
  ) => {
    setPatches(prev => {
      const existingPatch = prev[id]
      if (!existingPatch) {
        return prev
      }

      if (!keys || keys.length === 0) {
        const next = { ...prev }
        delete next[id]
        return next
      }

      const nextPatch = { ...existingPatch }
      for (const key of keys) {
        delete nextPatch[key]
      }

      if (Object.keys(nextPatch).length === 0) {
        const next = { ...prev }
        delete next[id]
        return next
      }

      return {
        ...prev,
        [id]: nextPatch,
      }
    })
  }, [])

  const stats = useMemo(
    () => (document ? computeStats(document) : EMPTY_STATS),
    [document]
  )

  return { document, getOrderedChildren, updateBlock, clearBlockPatch, stats }
}
