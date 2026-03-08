import ReactDOM from 'react-dom'
import { memo } from 'react'
import { useCodeMirrorViewContext } from '@/features/source-editor/components/codemirror-context'
import { SchemaPanel } from './schema-panel'
import { SchemaPanelConnectorStrip } from './schema-panel-connector-strip'
import useSchemaPanelLayout from '../hooks/use-schema-panel-layout'
import { useProjectExtraction } from '../hooks/use-project-extraction'
import { useSchemaPanelHover } from '../context/schema-panel-hover-context'
import { useEditorOpenDocContext } from '@/features/ide-react/context/editor-open-doc-context'

function SchemaPanelContainer() {
  const view = useCodeMirrorViewContext()
  const { showPanel, mini } = useSchemaPanelLayout()
  const { extractions, loading } = useProjectExtraction(view)
  const { hoveredParagraphId } = useSchemaPanelHover()
  const { currentDocumentId } = useEditorOpenDocContext()

  if (!view) {
    return null
  }

  // Current file's paragraphs for connector strip
  const docId = currentDocumentId || 'default'
  const currentDocParagraphs = extractions.find(d => d.docId === docId)?.paragraphs || []

  return ReactDOM.createPortal(
    <>
      {showPanel && <SchemaPanel view={view} mini={mini} extractions={extractions} loading={loading} />}
      {showPanel && (
        <SchemaPanelConnectorStrip
          view={view}
          paragraphs={currentDocParagraphs}
          hoveredParagraphId={hoveredParagraphId}
        />
      )}
    </>,
    view.scrollDOM
  )
}

export default memo(SchemaPanelContainer)
