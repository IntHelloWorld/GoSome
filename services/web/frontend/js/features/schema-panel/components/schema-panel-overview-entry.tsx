import React from 'react'
import classnames from 'classnames'
import { useTranslation } from 'react-i18next'
import MaterialIcon from '@/shared/components/material-icon'
import SchemaPanelStatusIcon from './schema-panel-status-icon'
import type { ExtractedParagraph } from '@/features/block-structure'
import { useProjectBlocks } from '@/features/composer/context/project-blocks-context'
import type { SummaryView } from '../utils/project-block-views'

interface SchemaPanelOverviewEntryProps {
    paragraph: ExtractedParagraph
    summary?: SummaryView
    label: string // P1, F1, T1 etc.
    isSelected: boolean
    targetId: string
    onClick: () => void
    /** Left indent in pixels, driven by section depth */
    indent?: number
}

/**
 * Derive a meaningful preview text for the entry.
 * Priority: summary text > paragraph text snippet > "(empty)"
 */
function getDisplayText(paragraph: ExtractedParagraph, summary?: SummaryView): string {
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
    targetId,
    onClick,
    indent = 0,
}) => {
    const isFigure = label.startsWith('F')
    const isTable = label.startsWith('T')
    const { setParagraphSyncStatus } = useProjectBlocks()
    const hasParagraphText = paragraph.text.trim().length > 0
    const syncStatus = summary?.syncStatus ?? 'empty'
    const displayStatus =
        summary?.status === 'generating'
            ? 'generating'
            : summary?.status === 'error' || summary?.errorTarget
                ? 'error'
                : syncStatus
    const displayText = getDisplayText(paragraph, summary)
    const { t } = useTranslation()

    const canChangeStatus =
        !!summary &&
        !!summary.summary?.trim() &&
        displayStatus !== 'generating' &&
        displayStatus !== 'error' &&
        syncStatus !== 'empty'

    return (
        <button
            type="button"
            className={classnames('schema-panel-overview-entry', {
                'schema-panel-overview-entry--selected': isSelected,
            })}
            data-composer-overview-target-id={targetId}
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
                    status={displayStatus}
                    size={12}
                    onStatusChange={(newStatus) => void setParagraphSyncStatus(paragraph.id, newStatus)}
                    canChangeStatus={canChangeStatus}
                    allowedStatuses={
                        hasParagraphText
                            ? undefined
                            : ['synced', 'source_stale']
                    }
                />
            </span>

            <span className="schema-panel-overview-entry-text">
                {displayText || (
                    <span className="schema-panel-overview-entry-empty">
                        {t('composer_block_empty')}
                    </span>
                )}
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
