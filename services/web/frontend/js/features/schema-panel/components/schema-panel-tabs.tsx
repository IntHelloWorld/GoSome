import React, { memo, useEffect } from 'react'
import classnames from 'classnames'
import AppIcon from '@/shared/components/app-icon'
import { useTranslation } from 'react-i18next'
import { useSchemaPanelView } from '../context/schema-panel-view-context'
import { useEditorPropertiesContext } from '@/features/ide-react/context/editor-properties-context'
import { Button } from '@/shared/components/ui/button'

const SchemaPanelTabs: React.FC = () => {
  const { view, setView } = useSchemaPanelView()
  const { t } = useTranslation()
  const { showVisual } = useEditorPropertiesContext()

  useEffect(() => {
    if (showVisual && view === 'cur_file') {
      setView('overview')
    }
  }, [setView, showVisual, view])

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        role="tab"
        aria-selected={view === 'cur_file'}
        aria-controls="schema-panel-current-file"
        id="schema-panel-tab-button-current-file"
        aria-disabled={showVisual}
        disabled={showVisual}
        className={classnames(
          'schema-panel-tab tw:h-full tw:rounded-none tw:text-[11px]',
          {
            'schema-panel-tab-active': view === 'cur_file',
          }
        )}
        onClick={() => setView('cur_file')}
      >
        <AppIcon name="description" />
        {t('current_file')}
      </Button>
      <Button
        type="button"
        variant="ghost"
        role="tab"
        aria-selected={view === 'overview'}
        aria-controls="schema-panel-overview"
        id="schema-panel-tab-button-overview"
        className={classnames(
          'schema-panel-tab tw:h-full tw:rounded-none tw:text-[11px]',
          {
            'schema-panel-tab-active': view === 'overview',
          }
        )}
        onClick={() => setView('overview')}
      >
        <AppIcon name="list" />
        {t('overview')}
      </Button>
    </>
  )
}

export default memo(SchemaPanelTabs)
