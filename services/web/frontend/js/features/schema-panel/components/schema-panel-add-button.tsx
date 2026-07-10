import React from 'react'
import { useTranslation } from 'react-i18next'

interface SchemaPanelAddButtonProps {
    position: 'above' | 'below'
    onAdd: () => void
}

export const SchemaPanelAddButton: React.FC<SchemaPanelAddButtonProps> = ({
    position,
    onAdd,
}) => {
    const { t } = useTranslation()

    return (
        <button
            type="button"
            className={`schema-panel-add-btn schema-panel-add-btn--${position}`}
            onClick={(e) => {
                e.stopPropagation()
                onAdd()
            }}
            title={t('schema_panel_add_paragraph')}
            aria-label={t(
                position === 'above'
                    ? 'schema_panel_add_paragraph_above'
                    : 'schema_panel_add_paragraph_below'
            )}
        >
            <span className="schema-panel-add-btn__icon">+</span>
        </button>
    )
}
