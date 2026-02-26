import React, { createContext, useContext, useState } from 'react'

type PanelView = 'cur_file' | 'overview'

interface SchemaPanelViewState {
  view: PanelView
  setView: (view: PanelView) => void
}

const SchemaPanelViewContext = createContext<SchemaPanelViewState | null>(null)

export const useSchemaPanelView = () => {
  const context = useContext(SchemaPanelViewContext)
  if (!context) {
    throw new Error('useSchemaPanelView must be used within SchemaPanelViewProvider')
  }
  return context
}

export const SchemaPanelViewProvider: React.FC<{
  children: React.ReactNode
}> = ({ children }) => {
  const [view, setView] = useState<PanelView>('cur_file')

  return (
    <SchemaPanelViewContext.Provider value={{ view, setView }}>
      {children}
    </SchemaPanelViewContext.Provider>
  )
}
