import React from 'react'
import classnames from 'classnames'
import { useTranslation } from 'react-i18next'
import MaterialIcon from '@/shared/components/material-icon'
import SchemaPanelStatusIcon from './schema-panel-status-icon'
import type { ExtractedParagraph, SchemaSummary } from '../types/schema-summary'
import { useSyncStatus } from '../hooks/use-sync-status'
import { useSchemaSummaries } from '../context/schema-summaries-context'

interface SchemaPanelOverviewEntryProps {
    paragraph: ExtractedParagraph
    summary?: SchemaSummary  // may not exist if no DB record yet
    label: string // P1, F1, T1 etc.
    isSelected: boolean
    onClick: () => void
    /** Left indent in pixels, driven by section depth */
    indent?: number
}

/**
 * Derive a meaningful preview text for the entry.
 * Priority: summary text > paragraph text snippet > "(empty)"
 */
function getDisplayText(paragraph: ExtractedParagraph, summary?: SchemaSummary): string {
    if (summary?.summary?.trim()) return summary.summary.trim()
    // For environments, show caption or env type
    if (paragraph.type === 'environment') {
        if (paragraph.caption) return paragraph.caption
        return paragraph.environmentType || 'environment'
    }
    // No summary yet — show empty
    return ''
}

export const SchemaPanelOverviewEntry: React.FC<SchemaPanelOverviewEntryProps> = ({
    paragraph,
    summary,
    label,
    isSelected,
    onClick,
    indent = 0,
}) => {
    const isFigure = label.startsWith('F')
    const isTable = label.startsWith('T')
    const { status: syncStatus } = useSyncStatus(paragraph, summary ?? null)
    const { actions } = useSchemaSummaries()
    const displayText = getDisplayText(paragraph, summary)
    const { t } = useTranslation()

    const canChangeStatus = !!summary && !!summary.summary?.trim() && syncStatus !== 'generating' && syncStatus !== 'error' && syncStatus !== 'empty'

    return (
        <button
            type="button"
            className={classnames('schema-panel-overview-entry', {
                'schema-panel-overview-entry--selected': isSelected,
            })}
            style={{ paddingLeft: `calc(var(--spacing-03) + ${indent}px)` }}
            onClick={onClick}
        >
            {isFigure && (
                <MaterialIcon
                    type="image"
                    className="schema-panel-overview-entry-type-icon"
                />
            )}
            {isTable && (
                <MaterialIcon
                    type="table_chart"
                    className="schema-panel-overview-entry-type-icon"
                />
            )}

            <span className="schema-panel-overview-entry-status">
                <SchemaPanelStatusIcon
                    status={syncStatus}
                    size={12}
                    onStatusChange={(newStatus) => actions.setSyncStatusOverride(paragraph.id, newStatus)}
                    canChangeStatus={canChangeStatus}
                />
            </span>

            <span className="schema-panel-overview-entry-text">
                {displayText || <span className="schema-panel-overview-entry-empty">(empty)</span>}
            </span>

            {paragraph.containsSectionCommand && (
                <span
                    className="schema-panel-overview-entry-warning"
                    title={t('schema_panel_section_command_warning')}
                >
                    <MaterialIcon type="warning" />
                </span>
            )}
        </button>
    )
}
