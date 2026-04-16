import React from 'react'
import { SchemaPanelViewProvider } from './schema-panel-view-context'
import { SchemaPanelHoverProvider } from './schema-panel-hover-context'
import { SchemaPanelWidthProvider } from './schema-panel-width-context'
import { ProjectExtractionProvider } from './project-extraction-context'
import { ComposerOverviewSyncProvider } from './composer-overview-sync-context'
import { ProjectBlocksProvider } from '@/features/composer/context/project-blocks-context'

interface SchemaPanelProvidersProps {
  children: React.ReactNode
}

export const SchemaPanelProviders: React.FC<SchemaPanelProvidersProps> = ({
  children,
}) => {
  return (
    <SchemaPanelWidthProvider>
      <SchemaPanelHoverProvider>
        <ComposerOverviewSyncProvider>
          <SchemaPanelViewProvider>
            <ProjectExtractionProvider>
              <ProjectBlocksProvider>{children}</ProjectBlocksProvider>
            </ProjectExtractionProvider>
          </SchemaPanelViewProvider>
        </ComposerOverviewSyncProvider>
      </SchemaPanelHoverProvider>
    </SchemaPanelWidthProvider>
  )
}
