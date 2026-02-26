import ReactDOM from 'react-dom'
import { memo } from 'react'
import { useCodeMirrorViewContext } from '@/features/source-editor/components/codemirror-context'
import { SchemaPanel } from './schema-panel'
import { SchemaPanelConnectorStrip } from './schema-panel-connector-strip'
import useSchemaPanelLayout from '../hooks/use-schema-panel-layout'

function SchemaPanelContainer() {
  const view = useCodeMirrorViewContext()
  const { showPanel, mini } = useSchemaPanelLayout()

  if (!view) {
    return null
  }

  return ReactDOM.createPortal(
    <>
      {showPanel && <SchemaPanel view={view} mini={mini} />}
      {showPanel && <SchemaPanelConnectorStrip view={view} />}
    </>,
    view.scrollDOM
  )
}

export default memo(SchemaPanelContainer)
