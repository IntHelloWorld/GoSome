import React, { useMemo } from 'react'
import classnames from 'classnames'
import { useSchemaPanelView } from '../context/schema-panel-view-context'
import SchemaPanelHeader from './schema-panel-header'
import { SchemaPanelCurrentFile } from './schema-panel-current-file'
import { SchemaPanelOverview } from './schema-panel-overview'
import SchemaPanelTabs from './schema-panel-tabs'
import { SchemaPanelGlobalErrorAlert } from './schema-panel-global-error-alert'
import { useIsNewEditorEnabled } from '@/features/ide-redesign/utils/new-editor-utils'
import { useSchemaPanelStyles } from '../hooks/use-schema-panel-styles'
import { useRegisterSchemaPanelAgentGeneration } from '../hooks/use-schema-panel-agent-generation'

interface SchemaPanelProps {
  view: any
  mini?: boolean
}

export const SchemaPanel: React.FC<SchemaPanelProps> = ({
  view,
  mini = false,
}) => {
  const { view: currentView } = useSchemaPanelView()
  const newEditor = useIsNewEditorEnabled()
  const styles = useSchemaPanelStyles()
  useRegisterSchemaPanelAgentGeneration()

  const activeView = useMemo(
    () => (mini ? 'cur_file' : currentView),
    [currentView, mini]
  )

  const containerClassName = classnames('schema-panel-container', {
    'schema-panel-mini': mini,
    'schema-panel-subview-overview': activeView === 'overview',
  })

  return (
    <div className={containerClassName} style={styles} data-testid="schema-panel">
      <SchemaPanelGlobalErrorAlert />
      <div className="schema-panel-inner">
        {!newEditor && !mini && <SchemaPanelHeader />}

        {activeView === 'cur_file' && (
          <div id="schema-panel-current-file" role="tabpanel">
            <SchemaPanelCurrentFile view={view} />
          </div>
        )}
        {activeView === 'overview' && (
          <div id="schema-panel-overview" role="tabpanel">
            <SchemaPanelOverview />
          </div>
        )}

        <div
          className="schema-panel-footer"
          id="schema-panel-tabs"
          role="tablist"
        >
          <SchemaPanelTabs />
        </div>
      </div>
    </div>
  )
}
