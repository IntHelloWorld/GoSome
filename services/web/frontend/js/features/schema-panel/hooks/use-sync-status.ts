import { useMemo } from 'react'
import type { ExtractedParagraph, SchemaSummary, SyncStatus } from '../types/schema-summary'

interface UseSyncStatusResult {
  status: SyncStatus
  isSynced: boolean
  needsUpdate: boolean
}

function hashText(text: string): string {
  let hash = 0
  for (let i = 0; i < text.length; i++) {
    const char = text.charCodeAt(i)
    hash = ((hash << 5) - hash) + char
    hash = hash & hash
  }
  return hash.toString(16)
}

export function useSyncStatus(
  paragraph: ExtractedParagraph | null,
  summary: SchemaSummary | null | undefined
): UseSyncStatusResult {
  const status = useMemo<SyncStatus>(() => {
    // If no summary: return 'empty'
    if (!summary) {
      return 'empty'
    }

    // If summary.status === 'generating': return 'generating'
    if (summary.status === 'generating') {
      return 'generating'
    }

    // If paragraph hash !== stored hash: return 'unsynced'
    if (paragraph && summary.paragraphHash) {
      const currentHash = hashText(paragraph.text)
      if (currentHash !== summary.paragraphHash) {
        return 'unsynced'
      }
    }

    // If summary was edited: return 'edited'
    // Check if summary status is 'completed' but paragraph text doesn't match
    if (summary.status === 'completed' && summary.syncStatus === 'edited') {
      return 'edited'
    }

    // If error: return 'error'
    if (summary.status === 'error') {
      return 'error'
    }

    // Otherwise: return 'synced'
    return 'synced'
  }, [paragraph, summary])

  return useMemo(
    () => ({
      status,
      isSynced: status === 'synced',
      needsUpdate: status === 'unsynced' || status === 'edited' || status === 'empty'
    }),
    [status]
  )
}
