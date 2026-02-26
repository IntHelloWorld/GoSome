import React, { memo } from 'react'
import classnames from 'classnames'
import MaterialIcon from '@/shared/components/material-icon'
import { useTranslation } from 'react-i18next'
import { useSchemaPanelView } from '../context/schema-panel-view-context'

const SchemaPanelTabs: React.FC = () => {
  const { view, setView } = useSchemaPanelView()
  const { t } = useTranslation()

  return (
    <>
      <button
        role="tab"
        aria-selected={view === 'cur_file'}
        aria-controls="schema-panel-current-file"
        id="schema-panel-tab-button-current-file"
        className={classnames('schema-panel-tab', {
          'schema-panel-tab-active': view === 'cur_file',
        })}
        onClick={() => setView('cur_file')}
      >
        <MaterialIcon type="description" />
        {t('current_file')}
      </button>
      <button
        role="tab"
        aria-selected={view === 'overview'}
        aria-controls="schema-panel-overview"
        id="schema-panel-tab-button-overview"
        className={classnames('schema-panel-tab', {
          'schema-panel-tab-active': view === 'overview',
        })}
        onClick={() => setView('overview')}
      >
        <MaterialIcon type="list" />
        {t('overview')}
      </button>
    </>
  )
}

export default memo(SchemaPanelTabs)
