import { ViewPlugin, EditorView } from '@codemirror/view'
import { Extension, ChangeSet, ChangeDesc } from '@codemirror/state'
import { debounce } from 'lodash'
import type { SchemaSummary, SyncStatus } from '../types/schema-summary'

/**
 * Type for ViewUpdate from CodeMirror
 */
interface ViewUpdate {
  docChanged: boolean
  changes: ChangeSet
}

/**
 * Options for the schema panel change listener
 */
export interface SchemaPanelChangeListenerOptions {
  /**
   * Array of summaries with their ranges to monitor for changes
   */
  summaries: SchemaSummary[]
  /**
   * Callback when a paragraph's content has changed and needs to be marked as unsynced
   */
  updateSyncStatus: (paragraphId: string, status: SyncStatus) => void
  /**
   * Debounce time in milliseconds (default: 300)
   */
  debounceMs?: number
}

/**
 * Check if a change range overlaps with a summary range
 */
function rangesOverlap(
  changeFrom: number,
  changeTo: number,
  summaryFrom: number,
  summaryTo: number
): boolean {
  // Check if the change intersects with the summary range
  return changeFrom < summaryTo && changeTo > summaryFrom
}

/**
 * Find all paragraphs affected by a set of changes
 */
function findAffectedParagraphs(
  changes: ChangeSet,
  summaries: SchemaSummary[]
): Set<string> {
  const affectedIds = new Set<string>()

  changes.iterChanges((
    fromA: number,
    toA: number,
    _fromB: number,
    _toB: number,
    _inserted: ChangeDesc
  ) => {
    // For each change, check if it overlaps with any summary range
    for (const summary of summaries) {
      if (rangesOverlap(fromA, toA, summary.from, summary.to)) {
        affectedIds.add(summary.paragraphId)
      }
    }
  })

  return affectedIds
}

/**
 * Create a CodeMirror extension that listens for document changes
 * and marks affected summaries as unsynced.
 *
 * Uses debouncing to avoid excessive updates on rapid typing.
 */
export const schemaPanelChangeListener = (
  options: SchemaPanelChangeListenerOptions
): Extension => {
  const { summaries, updateSyncStatus, debounceMs = 300 } = options

  // Track which paragraph IDs have already been marked to avoid redundant updates
  const markedAsUnsynced = new Set<string>()

  // Debounced function to process changes
  const processChanges = debounce(
    (affectedIds: Set<string>) => {
      for (const paragraphId of affectedIds) {
        // Only update if not already marked
        if (!markedAsUnsynced.has(paragraphId)) {
          updateSyncStatus(paragraphId, 'text_unsynced')
          markedAsUnsynced.add(paragraphId)
        }
      }
    },
    debounceMs,
    { leading: false, trailing: true }
  )

  return ViewPlugin.define(
    () => {
      return {
        update(update: ViewUpdate) {
          if (update.docChanged) {
            // Find affected paragraphs
            const affectedIds = findAffectedParagraphs(update.changes, summaries)

            if (affectedIds.size > 0) {
              processChanges(affectedIds)
            }
          }
        },
        destroy() {
          // Cancel any pending debounced calls
          processChanges.cancel()
        },
      }
    },
    {
      provide: () => {
        return EditorView.updateListener.of(() => {
          // This provides access to the update listener
          // The actual logic is in the ViewPlugin update method
        })
      },
    }
  )
}

/**
 * Factory function to create a configurable change listener.
 * This allows the extension to be reconfigured when summaries change.
 */
export function createSchemaPanelChangeListener(): {
  extension: Extension
  setSummaries: (summaries: SchemaSummary[]) => void
  setUpdateSyncStatusCallback: (callback: (paragraphId: string, status: SyncStatus) => void) => void
  resetMarkedParagraphs: () => void
} {
  let currentSummaries: SchemaSummary[] = []
  const markedAsUnsynced = new Set<string>()

  const processChangesDebounced = debounce(
    (
      affectedIds: Set<string>,
      updateSyncStatusFn: (paragraphId: string, status: SyncStatus) => void
    ) => {
      for (const paragraphId of affectedIds) {
        if (!markedAsUnsynced.has(paragraphId)) {
          updateSyncStatusFn(paragraphId, 'text_unsynced')
          markedAsUnsynced.add(paragraphId)
        }
      }
    },
    300,
    { leading: false, trailing: true }
  )

  let updateSyncStatusCallback: ((paragraphId: string, status: SyncStatus) => void) | null =
    null

  return {
    extension: ViewPlugin.define(() => ({
      update(update: ViewUpdate) {
        if (update.docChanged && updateSyncStatusCallback) {
          const affectedIds = findAffectedParagraphs(update.changes, currentSummaries)

          if (affectedIds.size > 0) {
            processChangesDebounced(affectedIds, updateSyncStatusCallback)
          }
        }
      },
      destroy() {
        processChangesDebounced.cancel()
      },
    })),
    setSummaries: (summaries: SchemaSummary[]) => {
      currentSummaries = summaries
      // Clear marked set when summaries are refreshed (e.g., after sync)
      markedAsUnsynced.clear()
    },
    setUpdateSyncStatusCallback: (callback: (paragraphId: string, status: SyncStatus) => void) => {
      updateSyncStatusCallback = callback
    },
    resetMarkedParagraphs: () => {
      markedAsUnsynced.clear()
    },
  }
}
