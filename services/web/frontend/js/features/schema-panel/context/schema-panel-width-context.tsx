import React, { createContext, useContext, useState } from 'react'

interface SchemaPanelWidthState {
  panelWidth: number
  setPanelWidth: (width: number) => void
}

const SchemaPanelWidthContext = createContext<SchemaPanelWidthState | null>(null)

export const useSchemaPanelWidth = () => {
  const context = useContext(SchemaPanelWidthContext)
  if (!context) {
    throw new Error('useSchemaPanelWidth must be used within SchemaPanelWidthProvider')
  }
  return context
}

export const SchemaPanelWidthProvider: React.FC<{
  children: React.ReactNode
  initialWidth?: number
}> = ({ children, initialWidth = 320 }) => {
  const [panelWidth, setPanelWidth] = useState<number>(initialWidth)

  return (
    <SchemaPanelWidthContext.Provider value={{ panelWidth, setPanelWidth }}>
      {children}
    </SchemaPanelWidthContext.Provider>
  )
}
