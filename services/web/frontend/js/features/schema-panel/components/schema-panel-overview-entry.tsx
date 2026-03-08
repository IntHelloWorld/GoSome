import React from 'react'
import classnames from 'classnames'
import { useTranslation } from 'react-i18next'
import MaterialIcon from '@/shared/components/material-icon'
import type { ExtractedParagraph, SchemaSummary } from '../types/schema-summary'

interface SchemaPanelOverviewEntryProps {
    paragraph: ExtractedParagraph
    summary?: SchemaSummary  // may not exist if no DB record yet
    label: string // P1, F1, T1 etc.
    isSelected: boolean
    onClick: () => void
    /** Left indent in pixels, driven by section depth */
    indent?: number
}

function getSyncStatusIcon(syncStatus?: string): {
    icon: string
    className: string
} {
    switch (syncStatus) {
        case 'synced':
            return { icon: 'circle', className: 'status-synced' }
        case 'unsynced':
        case 'edited':
            return { icon: 'circle', className: 'status-unsynced' }
        case 'generating':
            return { icon: 'sync', className: 'status-generating' }
        case 'error':
            return { icon: 'error', className: 'status-error' }
        case 'empty':
        default:
            return { icon: 'radio_button_unchecked', className: 'status-empty' }
    }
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
    // For paragraphs, show a snippet of the raw text
    const snippet = paragraph.text.slice(0, 80).replace(/\s+/g, ' ').trim()
    return snippet || ''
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
    const { icon, className: statusClassName } = getSyncStatusIcon(summary?.syncStatus)
    const displayText = getDisplayText(paragraph, summary)
    const { t } = useTranslation()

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

            <span className={`schema-panel-overview-entry-status ${statusClassName}`}>
                <MaterialIcon type={icon} />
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
