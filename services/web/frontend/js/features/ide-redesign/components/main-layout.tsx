import { ElementType, useState } from 'react'
import { Panel, PanelGroup } from 'react-resizable-panels'
import classNames from 'classnames'
import { HorizontalResizeHandle } from '@/features/ide-react/components/resize/horizontal-resize-handle'
import AgentPanelRoot from '@/features/agent/components/agent-panel-root'
import { useTranslation } from 'react-i18next'
import { RailLayout } from './rail/rail'
import { Toolbar } from './toolbar/toolbar'
import EditorWorkspace from './workspace/editor-workspace'
import { useRailContext } from '../contexts/rail-context'
import importOverleafModules from '../../../../macros/import-overleaf-module.macro'

const mainEditorLayoutPanels: Array<{
  import: { default: ElementType }
  path: string
}> = importOverleafModules('mainEditorLayoutPanels')

const mainEditorLayoutModalsModules: Array<{
  import: { default: ElementType }
  path: string
}> = importOverleafModules('mainEditorLayoutModals')

export default function MainLayout() {
  const [resizing, setResizing] = useState(false)
  const { resizing: railResizing } = useRailContext()
  const { t } = useTranslation()

  return (
    <div className="ide-redesign-main">
      <Toolbar />
      <div className="ide-redesign-body">
        <PanelGroup
          autoSaveId="ide-redesign-agent-editor-layout"
          direction="horizontal"
          className={classNames('ide-redesign-inner editor-workspace-shell', {
            'ide-panel-group-resizing': resizing || railResizing,
          })}
        >
          <Panel
            id="editor-agent-panel"
            order={1}
            defaultSize={22}
            minSize={18}
            maxSize={32}
            className="editor-agent-panel"
            tagName="aside"
            aria-label={t('agent')}
          >
            <AgentPanelRoot />
          </Panel>
          <HorizontalResizeHandle
            resizable
            onDragging={setResizing}
            className="editor-agent-resize-handle"
          />
          <Panel
            id="editor-workspace-center"
            order={2}
            minSize={30}
            tagName="main"
            aria-label={t('editor_interface')}
          >
            <EditorWorkspace />
          </Panel>
          <RailLayout />
          {mainEditorLayoutPanels.map(
            ({ import: { default: Component }, path }, index) => (
              <Component key={path} order={index + 4} />
            )
          )}
        </PanelGroup>
      </div>
      {mainEditorLayoutModalsModules.map(
        ({ import: { default: Component }, path }) => (
          <Component key={path} />
        )
      )}
    </div>
  )
}
