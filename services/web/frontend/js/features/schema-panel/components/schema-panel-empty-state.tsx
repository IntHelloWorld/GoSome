import React from 'react'
import MaterialIcon from '@/shared/components/material-icon'
import { useTranslation } from 'react-i18next'

export const SchemaPanelEmptyState: React.FC = () => {
  const { t } = useTranslation()

  return (
    <div className="schema-panel-empty-state">
      <div className="schema-panel-empty-state-inner">
        <div className="schema-panel-empty-state-icon">
          <MaterialIcon type="summarize" />
        </div>
        <p>
          <strong>{t('no_summaries_generated_yet')}</strong>
        </p>
        <p>{t('schema_panel_empty_state_hint')}</p>
      </div>
    </div>
  )
}
