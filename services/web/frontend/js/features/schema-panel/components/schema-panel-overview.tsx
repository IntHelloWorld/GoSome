import React from 'react'
import { useSchemaPanelView } from '../context/schema-panel-view-context'

interface SchemaPanelOverviewFile {
  name: string
  count: number
}

export const SchemaPanelOverview: React.FC = () => {
  const { view } = useSchemaPanelView()

  return (
    <div className="schema-panel-overview">
      <p>Overview view</p>
    </div>
  )
}
