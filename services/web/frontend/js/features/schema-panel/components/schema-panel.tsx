import React, { useMemo } from 'react'
import classnames from 'classnames'
import { useSchemaPanelView } from '../context/schema-panel-view-context'
import SchemaPanelHeader from './schema-panel-header'
import { SchemaPanelCurrentFile } from './schema-panel-current-file'
import { SchemaPanelOverview } from './schema-panel-overview'
import SchemaPanelTabs from './schema-panel-tabs'
import { useIsNewEditorEnabled } from '@/features/ide-redesign/utils/new-editor-utils'
import { useSchemaPanelStyles } from '../hooks/use-schema-panel-styles'
import { DocExtraction } from '../hooks/use-project-extraction'

interface SchemaPanelProps {
  view: any
  mini?: boolean
  extractions: DocExtraction[]
  loading: boolean
}

export const SchemaPanel: React.FC<SchemaPanelProps> = ({
  view,
  mini = false,
  extractions,
  loading,
}) => {
  const { view: currentView } = useSchemaPanelView()
  const newEditor = useIsNewEditorEnabled()
  const styles = useSchemaPanelStyles()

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
      <div className="schema-panel-inner">
        {!newEditor && !mini && <SchemaPanelHeader view={view} extractions={extractions} />}

        {activeView === 'cur_file' && (
          <div id="schema-panel-current-file" role="tabpanel">
            <SchemaPanelCurrentFile view={view} extractions={extractions} loading={loading} />
          </div>
        )}
        {activeView === 'overview' && (
          <div id="schema-panel-overview" role="tabpanel">
            <SchemaPanelOverview extractions={extractions} loading={loading} />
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
