import React, { createContext, useContext, useState, useCallback } from 'react'

/** UI-only state for connector rendering. Position data (from/to) flows via props. */
export interface ConnectorEntry {
  paragraphId: string
  entryRef: React.RefObject<HTMLDivElement> | null
  isPositioned: boolean
}

interface SchemaPanelConnectorState {
  entries: Map<string, ConnectorEntry>
  registerEntry: (paragraphId: string) => void
  unregisterEntry: (paragraphId: string) => void
  updateEntry: (paragraphId: string, updates: Partial<ConnectorEntry>) => void
}

const SchemaPanelConnectorContext = createContext<SchemaPanelConnectorState | null>(null)

export const useSchemaPanelConnector = () => {
  const context = useContext(SchemaPanelConnectorContext)
  if (!context) {
    throw new Error('useSchemaPanelConnector must be used within SchemaPanelConnectorProvider')
  }
  return context
}

export const SchemaPanelConnectorProvider: React.FC<{
  children: React.ReactNode
}> = ({ children }) => {
  const [entries, setEntries] = useState<Map<string, ConnectorEntry>>(new Map())

  const registerEntry = useCallback((paragraphId: string) => {
    setEntries(prev => {
      if (prev.has(paragraphId)) return prev
      const newEntries = new Map(prev)
      newEntries.set(paragraphId, {
        paragraphId,
        entryRef: null,
        isPositioned: false,
      })
      return newEntries
    })
  }, [])

  const unregisterEntry = useCallback((paragraphId: string) => {
    setEntries(prev => {
      if (!prev.has(paragraphId)) return prev
      const newEntries = new Map(prev)
      newEntries.delete(paragraphId)
      return newEntries
    })
  }, [])

  const updateEntry = useCallback((paragraphId: string, updates: Partial<ConnectorEntry>) => {
    setEntries(prev => {
      const entry = prev.get(paragraphId)
      if (!entry) return prev
      const newEntries = new Map(prev)
      newEntries.set(paragraphId, { ...entry, ...updates })
      return newEntries
    })
  }, [])

  return (
    <SchemaPanelConnectorContext.Provider value={{ entries, registerEntry, unregisterEntry, updateEntry }}>
      {children}
    </SchemaPanelConnectorContext.Provider>
  )
}
