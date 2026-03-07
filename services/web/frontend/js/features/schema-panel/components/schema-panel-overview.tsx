import React, { useMemo, useState, useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectSummaries } from '../hooks/use-project-summaries'
import { SchemaPanelOverviewFile } from './schema-panel-overview-file'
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
  const { summaries, loading: summariesLoading, error: summariesError, refetch } = useProjectSummaries()
  const [selectedEntryId, setSelectedEntryId] = useState<string | null>(null)

  const loading = extractionLoading || summariesLoading
  const error = summariesError

  // Group summaries by docId
  const summariesByDoc = useMemo(() => {
    const map = new Map<string, SchemaSummary[]>()
    for (const summary of summaries) {
      const docId = summary.docId
      if (!map.has(docId)) {
        map.set(docId, [])
      }
      map.get(docId)!.push(summary)
    }
    return map
  }, [summaries])

  // Compute stats
  const stats = useMemo(() => {
    let synced = 0, unsynced = 0, empty = 0, generating = 0, errored = 0
    for (const s of summaries) {
      if (s.isVirtual) continue
      switch (s.syncStatus) {
        case 'synced': synced++; break
        case 'unsynced':
        case 'edited': unsynced++; break
        case 'empty': empty++; break
        case 'generating': generating++; break
        case 'error': errored++; break
      }
    }
    return { synced, unsynced, empty, generating, errored, total: summaries.filter(s => !s.isVirtual).length }
  }, [summaries])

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

  const hasAnySummaries = summaries.length > 0

  return (
    <div className="schema-panel-overview" id="schema-panel-overview">
      {/* Stats bar */}
      {hasAnySummaries && (
        <div className="schema-panel-overview-stats">
          {stats.synced > 0 && (
            <div className="schema-panel-overview-stat schema-panel-overview-stat--synced">
              <span className="material-symbols-outlined schema-panel-overview-stat-icon">check_circle</span>
              <span className="schema-panel-overview-stat-label">{t('synced')}</span>
              <span className="schema-panel-overview-stat-count">{stats.synced}</span>
            </div>
          )}
          {stats.unsynced > 0 && (
            <div className="schema-panel-overview-stat schema-panel-overview-stat--unsynced">
              <span className="material-symbols-outlined schema-panel-overview-stat-icon">pending</span>
              <span className="schema-panel-overview-stat-label">{t('unsynced')}</span>
              <span className="schema-panel-overview-stat-count">{stats.unsynced}</span>
            </div>
          )}
          {stats.empty > 0 && (
            <div className="schema-panel-overview-stat schema-panel-overview-stat--empty">
              <span className="material-symbols-outlined schema-panel-overview-stat-icon">radio_button_unchecked</span>
              <span className="schema-panel-overview-stat-label">{t('empty')}</span>
              <span className="schema-panel-overview-stat-count">{stats.empty}</span>
            </div>
          )}
          {stats.generating > 0 && (
            <div className="schema-panel-overview-stat schema-panel-overview-stat--generating">
              <span className="material-symbols-outlined schema-panel-overview-stat-icon fa-spin">sync</span>
              <span className="schema-panel-overview-stat-label">{t('generating')}</span>
              <span className="schema-panel-overview-stat-count">{stats.generating}</span>
            </div>
          )}
          {stats.errored > 0 && (
            <div className="schema-panel-overview-stat schema-panel-overview-stat--error">
              <span className="material-symbols-outlined schema-panel-overview-stat-icon">error</span>
              <span className="schema-panel-overview-stat-label">{t('error')}</span>
              <span className="schema-panel-overview-stat-count">{stats.errored}</span>
            </div>
          )}
        </div>
      )}

      {/* File list — from doc-structures API, in compilation order */}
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
  )
}
