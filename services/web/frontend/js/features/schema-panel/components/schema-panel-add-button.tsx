import React from 'react'
import { useTranslation } from 'react-i18next'
import AppIcon from '@/shared/components/app-icon'
import { Button } from '@/shared/components/ui/button'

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
    <Button
      type="button"
      variant="outline"
      size="icon-xs"
      className={`schema-panel-add-btn schema-panel-add-btn--${position}`}
      onClick={event => {
        event.stopPropagation()
        onAdd()
      }}
      title={t('schema_panel_add_paragraph')}
      aria-label={t(
        position === 'above'
          ? 'schema_panel_add_paragraph_above'
          : 'schema_panel_add_paragraph_below'
      )}
    >
      <AppIcon name="add" />
    </Button>
  )
}
