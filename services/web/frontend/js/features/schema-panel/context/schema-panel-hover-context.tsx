import React, { createContext, useContext, useState, useCallback } from 'react'

interface SchemaPanelHoverState {
  hoveredParagraphId: string | null
  setHoveredParagraphId: (id: string | null) => void
}

const SchemaPanelHoverContext = createContext<SchemaPanelHoverState | null>(null)

export const useSchemaPanelHover = () => {
  const context = useContext(SchemaPanelHoverContext)
  if (!context) {
    throw new Error('useSchemaPanelHover must be used within SchemaPanelHoverProvider')
  }
  return context
}

export const SchemaPanelHoverProvider: React.FC<{
  children: React.ReactNode
}> = ({ children }) => {
  const [hoveredParagraphId, setHoveredParagraphId] = useState<string | null>(null)

  return (
    <SchemaPanelHoverContext.Provider value={{ hoveredParagraphId, setHoveredParagraphId }}>
      {children}
    </SchemaPanelHoverContext.Provider>
  )
}
