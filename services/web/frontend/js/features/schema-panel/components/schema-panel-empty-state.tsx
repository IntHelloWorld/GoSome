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
        <p>{t('no_summaries_generated_yet')}</p>
      </div>
    </div>
  )
}
