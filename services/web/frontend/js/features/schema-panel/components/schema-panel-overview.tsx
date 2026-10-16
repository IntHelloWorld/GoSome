import React, { useEffect, useMemo, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import AppIcon from '@/shared/components/app-icon'
import { SchemaPanelOverviewFile } from './schema-panel-overview-file'
import { SchemaPanelEmptyState } from './schema-panel-empty-state'
import { useProjectBlocks } from '@/features/composer/context/project-blocks-context'
import { useComposerOverviewSync } from '../context/composer-overview-sync-context'
import Button from '@/shared/components/shadcn/button'
import { Badge } from '@/shared/components/ui/badge'

export const SchemaPanelOverview: React.FC = () => {
  const { t } = useTranslation()
  const scrollContainerRef = useRef<HTMLDivElement>(null)
  const {
    document,
    stats,
    loading,
    error,
    reloadSummaries,
    getBlocksByDoc,
    isMoveProjectionActive,
  } = useProjectBlocks()
  const { activeTargetId } = useComposerOverviewSync()
  const stableBlocksByDocRef = useRef(
    new Map<string, ReturnType<typeof getBlocksByDoc>>()
  )
  const documents = useMemo(
    () => Object.values(document.sourceDocuments),
    [document.sourceDocuments]
  )

  const getOverviewBlocksByDoc = (docId: string) => {
    const blocks = getBlocksByDoc(docId)
    if (isMoveProjectionActive) {
      return stableBlocksByDocRef.current.get(docId) ?? blocks
    }

    stableBlocksByDocRef.current.set(docId, blocks)
    return blocks
  }

  // Compute global minLevel for normalizing LaTeX section levels
  const minLevel = useMemo(() => {
    let min = Infinity
    for (const doc of documents) {
      for (const section of doc.sections) {
        if (section.level < min) min = section.level
      }
    }
    return min === Infinity ? 0 : min
  }, [documents])

  useEffect(() => {
    if (!activeTargetId || !scrollContainerRef.current) {
      return
    }

    const target = scrollContainerRef.current.querySelector<HTMLElement>(
      `[data-composer-overview-target-id="${activeTargetId}"]`
    )
    target?.scrollIntoView({ block: 'nearest' })
  }, [activeTargetId])

  if (loading) {
    return (
      <div className="schema-panel-overview" id="schema-panel-overview">
        <div className="schema-panel-overview-loading">
          <AppIcon name="progress_activity" className="tw:animate-spin" />{' '}
          {t('loading')}...
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="schema-panel-overview" id="schema-panel-overview">
        <div className="schema-panel-overview-error">
          <p>{t('something_went_wrong')}</p>
          <Button size="sm" variant="secondary" onClick={reloadSummaries}>
            {t('retry')}
          </Button>
        </div>
      </div>
    )
  }

  const STAT_ITEMS = [
    { key: 'synced', icon: 'check_circle', count: stats.synced },
    { key: 'summary-stale', icon: 'arrow_back', count: stats.summaryStale },
    { key: 'source-stale', icon: 'arrow_forward', count: stats.sourceStale },
    { key: 'empty', icon: 'radio_button_unchecked', count: stats.empty },
    { key: 'generating', icon: 'sync', count: stats.generating },
    { key: 'error', icon: 'error', count: stats.errored },
  ] as const

  return (
    <div className="schema-panel-overview" id="schema-panel-overview">
      {/* Stats bar — fixed at top, outside scroll */}
      <div className="schema-panel-overview-stats">
        {STAT_ITEMS.map(({ key, icon, count }) => (
          <Badge
            key={key}
            variant="outline"
            className={`schema-panel-overview-stat schema-panel-overview-stat--${key}${count === 0 ? ' schema-panel-overview-stat--zero' : ''}`}
            title={t(`schema_panel_status_${key}`)}
          >
            <AppIcon
              name={icon}
              className={`schema-panel-overview-stat-icon${key === 'generating' && count > 0 ? ' app-icon-spin' : ''}`}
            />
            <span className="schema-panel-overview-stat-count">{count}</span>
          </Badge>
        ))}
      </div>

      {/* Scrollable content */}
      <div className="schema-panel-overview-scroll" ref={scrollContainerRef}>
        {documents.length > 0 ? (
          <div className="schema-panel-overview-files">
            {documents.map(doc => (
              <SchemaPanelOverviewFile
                key={doc.docId}
                doc={doc}
                blocks={getOverviewBlocksByDoc(doc.docId)}
                activeTargetId={activeTargetId}
                minLevel={minLevel}
              />
            ))}
          </div>
        ) : (
          <SchemaPanelEmptyState />
        )}
      </div>
    </div>
  )
}
