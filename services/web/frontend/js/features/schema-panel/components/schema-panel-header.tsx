import React, { memo } from 'react'
import { useTranslation } from 'react-i18next'
import { PanelHeading } from '@/shared/components/panel-heading'
import useSchemaPanelLayout from '../hooks/use-schema-panel-layout'
import RailPanelHeader from '@/features/ide-redesign/components/rail/rail-panel-header'
import { useIsNewEditorEnabled } from '@/features/ide-redesign/utils/new-editor-utils'

const SchemaPanelHeader: React.FC = () => {
  const { closeSchemaPanel } = useSchemaPanelLayout()
  const { t } = useTranslation()
  const newEditor = useIsNewEditorEnabled()

  return (
    <div className="schema-panel-header">
      {newEditor ? (
        <RailPanelHeader title={t('schema_panel')} />
      ) : (
        <PanelHeading title={t('schema_panel')} handleClose={closeSchemaPanel} />
      )}
    </div>
  )
}

export default memo(SchemaPanelHeader)
