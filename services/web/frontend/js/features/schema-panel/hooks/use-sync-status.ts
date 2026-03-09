import { useMemo } from 'react'
import type { ExtractedParagraph, SchemaSummary, SyncStatus } from '../types/schema-summary'

interface UseSyncStatusResult {
  status: SyncStatus
  isSynced: boolean
  needsUpdate: boolean
}

export function hashText(text: string): string {
  let hash = 0
  for (let i = 0; i < text.length; i++) {
    const char = text.charCodeAt(i)
    hash = ((hash << 5) - hash) + char
    hash = hash & hash
  }
  return hash.toString(16)
}

/**
 * Pure function to compute sync status.
 * Used by both the useSyncStatus hook (current file) and overview stats.
 */
export function computeSyncStatus(
  paragraph: ExtractedParagraph | null,
  summary: SchemaSummary | null | undefined
): SyncStatus {
  if (!summary) return 'empty'
  if (summary.status === 'generating') return 'generating'
  if (summary.status === 'error') return 'error'

  // Summary record exists but has no actual content
  if (!summary.summary?.trim()) return 'empty'

  // User override takes precedence over automatic detection
  if (summary.syncStatusOverride) return summary.syncStatusOverride

  // Text unsynced: detected by change listener (field) OR hash mismatch
  // Priority: text_unsynced > summary_unsynced (if both changed,
  // the summary is based on stale text and needs regeneration)
  if (summary.syncStatus === 'text_unsynced') return 'text_unsynced'
  if (paragraph && summary.paragraphHash) {
    const currentHash = hashText(paragraph.text)
    if (currentHash !== summary.paragraphHash) return 'text_unsynced'
  }

  if (summary.syncStatus === 'summary_unsynced') return 'summary_unsynced'

  return 'synced'
}

export function useSyncStatus(
  paragraph: ExtractedParagraph | null,
  summary: SchemaSummary | null | undefined
): UseSyncStatusResult {
  const status = useMemo<SyncStatus>(
    () => computeSyncStatus(paragraph, summary),
    [paragraph, summary]
  )

  return useMemo(
    () => ({
      status,
      isSynced: status === 'synced',
      needsUpdate: status === 'text_unsynced' || status === 'summary_unsynced' || status === 'empty'
    }),
    [status]
  )
}
