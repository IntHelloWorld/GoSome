import React from 'react'

interface SchemaPanelAddButtonProps {
    position: 'above' | 'below'
    onAdd: () => void
}

export const SchemaPanelAddButton: React.FC<SchemaPanelAddButtonProps> = ({
    position,
    onAdd,
}) => {
    return (
        <button
            type="button"
            className={`schema-panel-add-btn schema-panel-add-btn--${position}`}
            onClick={(e) => {
                e.stopPropagation()
                onAdd()
            }}
            title="添加新段落"
            aria-label={position === 'above' ? '在上方添加新段落' : '在下方添加新段落'}
        >
            <span className="schema-panel-add-btn__icon">+</span>
        </button>
    )
}
