import React from 'react'
import AppIcon from '@/shared/components/app-icon'
import { useTranslation } from 'react-i18next'
import { Card } from '@/shared/components/ui/card'

export const SchemaPanelEmptyState: React.FC = () => {
  const { t } = useTranslation()

  return (
    <div className="schema-panel-empty-state">
      <Card
        size="sm"
        className="schema-panel-empty-state-inner tw:rounded-lg tw:bg-card tw:py-6 tw:text-center"
      >
        <div className="schema-panel-empty-state-icon">
          <AppIcon name="summarize" />
        </div>
        <p>
          <strong>{t('no_summaries_generated_yet')}</strong>
        </p>
        <p>{t('schema_panel_empty_state_hint')}</p>
      </Card>
    </div>
  )
}
