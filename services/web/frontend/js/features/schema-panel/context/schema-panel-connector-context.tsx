import React, { createContext, useContext, useState, useCallback } from 'react'
import type { ExtractedParagraph } from '../types/schema-summary'

interface ConnectorEntry {
  paragraphId: string
  from: number
  to: number
  entryRef: React.RefObject<HTMLDivElement> | null
  isHovered: boolean
  isPositioned: boolean
}

interface SchemaPanelConnectorState {
  entries: Map<string, ConnectorEntry>
  registerEntry: (paragraphId: string, from: number, to: number) => void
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

  const registerEntry = useCallback((paragraphId: string, from: number, to: number) => {
    setEntries(prev => {
      const existing = prev.get(paragraphId)
      if (existing) {
        // Entry exists - only update positions if changed, preserve other properties
        if (existing.from === from && existing.to === to) {
          return prev // No change needed
        }
        // Positions changed - update but preserve ref and flags
        const newEntries = new Map(prev)
        newEntries.set(paragraphId, { ...existing, from, to })
        return newEntries
      }
      // New entry
      const newEntries = new Map(prev)
      newEntries.set(paragraphId, {
        paragraphId,
        from,
        to,
        entryRef: null,
        isHovered: false,
        isPositioned: false,
      })
      return newEntries
    })
  }, [])

  const unregisterEntry = useCallback((paragraphId: string) => {
    setEntries(prev => {
      const newEntries = new Map(prev)
      newEntries.delete(paragraphId)
      return newEntries
    })
  }, [])

  const updateEntry = useCallback((paragraphId: string, updates: Partial<ConnectorEntry>) => {
    setEntries(prev => {
      const newEntries = new Map(prev)
      const entry = newEntries.get(paragraphId)
      if (entry) {
        newEntries.set(paragraphId, { ...entry, ...updates })
      }
      return newEntries
    })
  }, [])

  return (
    <SchemaPanelConnectorContext.Provider value={{ entries, registerEntry, unregisterEntry, updateEntry }}>
      {children}
    </SchemaPanelConnectorContext.Provider>
  )
}
