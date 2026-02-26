import React from 'react'

interface SchemaPanelOverviewFileProps {
  name: string
  count: number
}

export const SchemaPanelOverviewFile: React.FC<SchemaPanelOverviewFileProps> = ({
  name,
  count,
}) => {
  return (
    <div className="schema-panel-overview-file">
      <span className="schema-panel-overview-file__name">{name}</span>
      <span className="schema-panel-overview-file__count">{count}</span>
    </div>
  )
}
