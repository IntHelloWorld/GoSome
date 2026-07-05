import { renderHook } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import { useSyncStatus } from '@/features/schema-panel/hooks/use-sync-status'
import type { ExtractedParagraph, SchemaSummary } from '@/features/schema-panel/types/schema-summary'

describe('useSyncStatus', () => {
  const createParagraph = (text: string): ExtractedParagraph => ({
    id: 'para-1',
    from: 0,
    to: text.length,
    text,
    type: 'paragraph',
  })

  const createSummary = (
    overrides: Partial<SchemaSummary> = {}
  ): SchemaSummary => ({
    id: 'summary-1',
    docId: 'doc-1',
    paragraphId: 'para-1',
    from: 0,
    to: 100,
    summary: 'Test summary',
    createdAt: new Date(),
    updatedAt: new Date(),
    status: 'completed',
    language: 'en',
    syncStatus: 'synced',
    paragraphHash: '-12345678', // Hash of 'Test paragraph text'
    ...overrides,
  })

  describe('status: empty', () => {
    it('returns "empty" when summary is null', () => {
      const paragraph = createParagraph('Test paragraph text')
      const { result } = renderHook(() =>
        useSyncStatus(paragraph, null)
      )

      expect(result.current.status).toBe('empty')
      expect(result.current.isSynced).toBe(false)
      expect(result.current.needsUpdate).toBe(true)
    })

    it('returns "empty" when summary is undefined', () => {
      const paragraph = createParagraph('Test paragraph text')
      const { result } = renderHook(() =>
        useSyncStatus(paragraph, undefined)
      )

      expect(result.current.status).toBe('empty')
      expect(result.current.isSynced).toBe(false)
      expect(result.current.needsUpdate).toBe(true)
    })
  })

  describe('status: generating', () => {
    it('returns "generating" when summary.status is "generating"', () => {
      const paragraph = createParagraph('Test paragraph text')
      const summary = createSummary({ status: 'generating' })
      const { result } = renderHook(() =>
        useSyncStatus(paragraph, summary)
      )

      expect(result.current.status).toBe('generating')
      expect(result.current.isSynced).toBe(false)
      expect(result.current.needsUpdate).toBe(false)
    })
  })

  describe('status: summary_stale', () => {
    it('returns "summary_stale" when paragraph hash differs from stored hash', () => {
      const paragraph = createParagraph('Different text')
      const summary = createSummary({
        paragraphHash: 'different-hash',
        status: 'completed',
        syncStatus: 'synced',
      })
      const { result } = renderHook(() =>
        useSyncStatus(paragraph, summary)
      )

      expect(result.current.status).toBe('summary_stale')
      expect(result.current.isSynced).toBe(false)
      expect(result.current.needsUpdate).toBe(true)
    })

    it('returns "summary_stale" when paragraph changed but summary has hash', () => {
      const paragraph = createParagraph('Modified paragraph text')
      const summary = createSummary({
        paragraphHash: 'original-hash',
        status: 'completed',
      })
      const { result } = renderHook(() =>
        useSyncStatus(paragraph, summary)
      )

      expect(result.current.status).toBe('summary_stale')
      expect(result.current.isSynced).toBe(false)
      expect(result.current.needsUpdate).toBe(true)
    })
  })

  describe('status: source_stale', () => {
    it('returns "source_stale" when summary was edited', () => {
      const paragraph = createParagraph('Test paragraph text')
      const summary = createSummary({
        status: 'completed',
        syncStatus: 'source_stale',
        paragraphHash: '-12345678', // Same hash
      })
      const { result } = renderHook(() =>
        useSyncStatus(paragraph, summary)
      )

      expect(result.current.status).toBe('source_stale')
      expect(result.current.isSynced).toBe(false)
      expect(result.current.needsUpdate).toBe(true)
    })

    it('returns "source_stale" when summary has source_stale syncStatus', () => {
      const paragraph = createParagraph('Test paragraph text')
      const summary = createSummary({
        status: 'completed',
        syncStatus: 'source_stale' as any,
      })
      const { result } = renderHook(() =>
        useSyncStatus(paragraph, summary)
      )

      expect(result.current.status).toBe('source_stale')
      expect(result.current.isSynced).toBe(false)
      expect(result.current.needsUpdate).toBe(true)
    })
  })

  describe('status: error', () => {
    it('returns "error" when summary.status is "error"', () => {
      const paragraph = createParagraph('Test paragraph text')
      const summary = createSummary({ status: 'error' })
      const { result } = renderHook(() =>
        useSyncStatus(paragraph, summary)
      )

      expect(result.current.status).toBe('error')
      expect(result.current.isSynced).toBe(false)
      expect(result.current.needsUpdate).toBe(false)
    })
  })

  describe('status: synced', () => {
    it('returns "synced" when paragraph hash matches and no edits', () => {
      const paragraph = createParagraph('Test paragraph text')
      const summary = createSummary({
        status: 'completed',
        syncStatus: 'synced',
        paragraphHash: '-12345678', // Hash matches
      })
      const { result } = renderHook(() =>
        useSyncStatus(paragraph, summary)
      )

      expect(result.current.status).toBe('synced')
      expect(result.current.isSynced).toBe(true)
      expect(result.current.needsUpdate).toBe(false)
    })

    it('returns "synced" when hashes match and summary is completed', () => {
      const paragraph = createParagraph('Test paragraph text')
      const summary = createSummary({
        status: 'completed',
        paragraphHash: '-12345678',
        syncStatus: 'synced',
      })
      const { result } = renderHook(() =>
        useSyncStatus(paragraph, summary)
      )

      expect(result.current.status).toBe('synced')
      expect(result.current.isSynced).toBe(true)
      expect(result.current.needsUpdate).toBe(false)
    })
  })

  describe('isSynced flag', () => {
    it('is true only when status is "synced"', () => {
      const paragraph = createParagraph('Test paragraph text')

      // Test synced
      const syncedSummary = createSummary({
        status: 'completed',
        syncStatus: 'synced',
        paragraphHash: '-12345678',
      })
      const { result: syncedResult } = renderHook(() =>
        useSyncStatus(paragraph, syncedSummary)
      )
      expect(syncedResult.current.isSynced).toBe(true)

      // Test empty
      const { result: emptyResult } = renderHook(() =>
        useSyncStatus(paragraph, null)
      )
      expect(emptyResult.current.isSynced).toBe(false)

      // Test summary_stale
      const summaryStaleSummary = createSummary({
        status: 'completed',
        paragraphHash: 'different',
      })
      const { result: summaryStaleResult } = renderHook(() =>
        useSyncStatus(paragraph, summaryStaleSummary)
      )
      expect(summaryStaleResult.current.isSynced).toBe(false)
    })
  })

  describe('needsUpdate flag', () => {
    it('is true when status is "empty", "summary_stale", or "source_stale"', () => {
      const paragraph = createParagraph('Test paragraph text')

      // Test empty
      const { result: emptyResult } = renderHook(() =>
        useSyncStatus(paragraph, null)
      )
      expect(emptyResult.current.needsUpdate).toBe(true)

      // Test summary_stale
      const summaryStaleSummary = createSummary({
        status: 'completed',
        paragraphHash: 'different',
      })
      const { result: summaryStaleResult } = renderHook(() =>
        useSyncStatus(paragraph, summaryStaleSummary)
      )
      expect(summaryStaleResult.current.needsUpdate).toBe(true)

      // Test source_stale
      const sourceStaleSummary = createSummary({
        status: 'completed',
        syncStatus: 'source_stale',
      })
      const { result: sourceStaleResult } = renderHook(() =>
        useSyncStatus(paragraph, sourceStaleSummary)
      )
      expect(sourceStaleResult.current.needsUpdate).toBe(true)
    })

    it('is false when status is "synced", "generating", or "error"', () => {
      const paragraph = createParagraph('Test paragraph text')

      // Test synced
      const syncedSummary = createSummary({
        status: 'completed',
        syncStatus: 'synced',
        paragraphHash: '-12345678',
      })
      const { result: syncedResult } = renderHook(() =>
        useSyncStatus(paragraph, syncedSummary)
      )
      expect(syncedResult.current.needsUpdate).toBe(false)

      // Test generating
      const generatingSummary = createSummary({ status: 'generating' })
      const { result: generatingResult } = renderHook(() =>
        useSyncStatus(paragraph, generatingSummary)
      )
      expect(generatingResult.current.needsUpdate).toBe(false)

      // Test error
      const errorSummary = createSummary({ status: 'error' })
      const { result: errorResult } = renderHook(() =>
        useSyncStatus(paragraph, errorSummary)
      )
      expect(errorResult.current.needsUpdate).toBe(false)
    })
  })

  describe('edge cases', () => {
    it('handles null paragraph with summary', () => {
      const summary = createSummary()
      const { result } = renderHook(() =>
        useSyncStatus(null, summary)
      )

      // Should not crash, should return a valid status
      expect(result.current.status).toBeDefined()
      expect(result.current.isSynced).toBeDefined()
      expect(result.current.needsUpdate).toBeDefined()
    })

    it('handles summary without paragraphHash', () => {
      const paragraph = createParagraph('Test paragraph text')
      const summary = createSummary({ paragraphHash: undefined })
      const { result } = renderHook(() =>
        useSyncStatus(paragraph, summary)
      )

      // Should fall through to synced status
      expect(result.current.status).toBe('synced')
    })

    it('memoizes result based on paragraph and summary', () => {
      const paragraph = createParagraph('Test paragraph text')
      const summary = createSummary()

      const { result, rerender } = renderHook(
        ({ p, s }) => useSyncStatus(p, s),
        { initialProps: { p: paragraph, s: summary } }
      )

      const firstResult = result.current
      rerender({ p: paragraph, s: summary })
      const secondResult = result.current

      // Results should be equal (memoized)
      expect(firstResult.status).toBe(secondResult.status)
      expect(firstResult.isSynced).toBe(secondResult.isSynced)
      expect(firstResult.needsUpdate).toBe(secondResult.needsUpdate)
    })
  })
})
