import { createPortal } from 'react-dom'
import { memo } from 'react'
import { useCodeMirrorViewContext } from '@/features/source-editor/components/codemirror-context'
import { SchemaPanel } from './schema-panel'
import useSchemaPanelLayout from '../hooks/use-schema-panel-layout'
import SchemaPanelHeader from './schema-panel-header'

function SchemaPanelContainer() {
  const view = useCodeMirrorViewContext()
  const { showPanel, mini } = useSchemaPanelLayout()

  const dock = document.getElementById('editor-right-schema-panel')

  if (!view || !dock) {
    return null
  }

  return createPortal(
    <>
      {showPanel && !mini && <SchemaPanelHeader />}
      {showPanel && <SchemaPanel view={view} mini={mini} />}
    </>,
    dock
  )
}

export default memo(SchemaPanelContainer)
