import React, { useMemo, useState, useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import MaterialIcon from '@/shared/components/material-icon'
import { useProjectSummaries } from '../hooks/use-project-summaries'
import { SchemaPanelOverviewFile } from './schema-panel-overview-file'
import { computeSyncStatus } from '../hooks/use-sync-status'
import { useSchemaSummaries } from '../context/schema-summaries-context'
import type { SchemaSummary } from '../types/schema-summary'
import { DocExtraction } from '../hooks/use-project-extraction'

interface SchemaPanelOverviewProps {
  extractions: DocExtraction[]
  loading: boolean
}

export const SchemaPanelOverview: React.FC<SchemaPanelOverviewProps> = ({
  extractions,
  loading: extractionLoading
}) => {
  const { t } = useTranslation()
  const { summaries: apiSummaries, loading: summariesLoading, error: summariesError, refetch } = useProjectSummaries()
  const { docId: currentDocId, state: currentFileState } = useSchemaSummaries()
  const [selectedEntryId, setSelectedEntryId] = useState<string | null>(null)

  const loading = extractionLoading || summariesLoading
  const error = summariesError

  // Merge API summaries with current file context (context is the
  // single source of truth for the current document, handles deletes).
  // Use docId directly from context — never infer it from stale summary data.
  const mergedSummaries = useMemo(() => {
    const contextSummaries = currentFileState.summaries
    const contextValues = Object.values(contextSummaries)
    if (!currentDocId || contextValues.length === 0) return apiSummaries
    if (!contextValues.every(summary => summary.docId === currentDocId)) {
      return apiSummaries
    }

    // For the current doc, use ONLY context data; for other docs, keep API data
    const otherDocSummaries = apiSummaries.filter(s => s.docId !== currentDocId)
    return [...otherDocSummaries, ...contextValues]
  }, [apiSummaries, currentFileState.summaries, currentDocId])

  // Group summaries by docId
  const summariesByDoc = useMemo(() => {
    const map = new Map<string, SchemaSummary[]>()
    for (const summary of mergedSummaries) {
      const docId = summary.docId
      if (!map.has(docId)) {
        map.set(docId, [])
      }
      map.get(docId)!.push(summary)
    }
    return map
  }, [mergedSummaries])

  // Build a summary lookup from merged data
  const summaryMap = useMemo(() => {
    const map = new Map<string, SchemaSummary>()
    for (const s of mergedSummaries) {
      map.set(s.paragraphId, s)
    }
    return map
  }, [mergedSummaries])

  // Compute stats based on ALL paragraphs (not just summaries)
  const stats = useMemo(() => {
    let synced = 0, textUnsynced = 0, summaryUnsynced = 0, empty = 0, generating = 0, errored = 0
    let total = 0
    for (const doc of extractions) {
      for (const p of doc.paragraphs) {
        total++
        const summary = summaryMap.get(p.id) || null
        const status = computeSyncStatus(p, summary)
        switch (status) {
          case 'synced': synced++; break
          case 'text_unsynced': textUnsynced++; break
          case 'summary_unsynced': summaryUnsynced++; break
          case 'empty': empty++; break
          case 'generating': generating++; break
          case 'error': errored++; break
        }
      }
    }
    return { synced, textUnsynced, summaryUnsynced, empty, generating, errored, total }
  }, [extractions, summaryMap])

  // Compute global minLevel for normalizing LaTeX section levels
  const minLevel = useMemo(() => {
    let min = Infinity
    for (const doc of extractions) {
      for (const section of doc.sections) {
        if (section.level < min) min = section.level
      }
    }
    return min === Infinity ? 0 : min
  }, [extractions])

  const handleSelectEntry = useCallback((entryId: string) => {
    setSelectedEntryId(entryId)
  }, [])

  if (loading) {
    return (
      <div className="schema-panel-overview" id="schema-panel-overview">
        <div className="schema-panel-overview-loading">
          <i className="fa fa-spinner fa-spin" /> {t('loading')}...
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="schema-panel-overview" id="schema-panel-overview">
        <div className="schema-panel-overview-error">
          <p>{t('something_went_wrong')}</p>
          <button className="btn btn-sm btn-default" onClick={refetch}>
            {t('retry')}
          </button>
        </div>
      </div>
    )
  }

  const STAT_ITEMS = [
    { key: 'synced', icon: 'check_circle', count: stats.synced },
    { key: 'text-unsynced', icon: 'arrow_back', count: stats.textUnsynced },
    { key: 'summary-unsynced', icon: 'arrow_forward', count: stats.summaryUnsynced },
    { key: 'empty', icon: 'radio_button_unchecked', count: stats.empty },
    { key: 'generating', icon: 'sync', count: stats.generating },
    { key: 'error', icon: 'error', count: stats.errored },
  ] as const

  return (
    <div className="schema-panel-overview" id="schema-panel-overview">
      {/* Stats bar — fixed at top, outside scroll */}
      <div className="schema-panel-overview-stats">
        {STAT_ITEMS.map(({ key, icon, count }) => (
          <div
            key={key}
            className={`schema-panel-overview-stat schema-panel-overview-stat--${key}${count === 0 ? ' schema-panel-overview-stat--zero' : ''}`}
            title={t(`schema_panel_status_${key}`)}
          >
            <MaterialIcon
              type={icon}
              className={`schema-panel-overview-stat-icon${key === 'generating' && count > 0 ? ' fa-spin' : ''}`}
            />
            <span className="schema-panel-overview-stat-count">{count}</span>
          </div>
        ))}
      </div>

      {/* Scrollable content */}
      <div className="schema-panel-overview-scroll">
        {extractions.length > 0 ? (
          <div className="schema-panel-overview-files">
            {extractions.map(doc => (
              <SchemaPanelOverviewFile
                key={doc.docId}
                docStructure={doc}
                summaries={summariesByDoc.get(doc.docId) || []}
                selectedEntryId={selectedEntryId}
                onSelectEntry={handleSelectEntry}
                minLevel={minLevel}
              />
            ))}
          </div>
        ) : (
          <div className="schema-panel-overview-empty">
            <p>{t('no_schema_summaries')}</p>
          </div>
        )}
      </div>
    </div>
  )
}
