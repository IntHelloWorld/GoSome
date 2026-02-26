import React from 'react'
import { useProjectContext } from '@/shared/context/project-context'
import { useEditorOpenDocContext } from '@/features/ide-react/context/editor-open-doc-context'
import { SchemaSummariesProvider } from './schema-summaries-context'
import { SchemaPanelViewProvider } from './schema-panel-view-context'
import { SchemaPanelHoverProvider } from './schema-panel-hover-context'
import { SchemaPanelConnectorProvider } from './schema-panel-connector-context'
import { SchemaPanelWidthProvider } from './schema-panel-width-context'

interface SchemaPanelProvidersProps {
  children: React.ReactNode
}

export const SchemaPanelProviders: React.FC<SchemaPanelProvidersProps> = ({
  children,
}) => {
  const { features } = useProjectContext()
  const { currentDocumentId } = useEditorOpenDocContext()

  if (!features?.schemaPanelVisible) {
    return <>{children}</>
  }

  const docId = currentDocumentId || 'default'

  return (
    <SchemaPanelWidthProvider>
      <SchemaPanelConnectorProvider>
        <SchemaPanelHoverProvider>
          <SchemaPanelViewProvider>
            <SchemaSummariesProvider docId={docId}>
              {children}
            </SchemaSummariesProvider>
          </SchemaPanelViewProvider>
        </SchemaPanelHoverProvider>
      </SchemaPanelConnectorProvider>
    </SchemaPanelWidthProvider>
  )
}
