import React, { useState, useCallback } from 'react'
import { SchemaSummary } from '../types/schema-summary'

export type SchemaSummaries = Record<string, SchemaSummary>

interface SchemaSummariesState {
  summaries: SchemaSummaries
}

const SchemaSummariesContext = React.createContext<{
  state: SchemaSummariesState
  actions: SchemaSummariesActions
} | null>(null)

interface SchemaSummariesActions {
  generateSummary: (paragraphId: string, text: string, language: string) => Promise<void>
  regenerateSummary: (summaryId: string) => Promise<void>
  deleteSummary: (summaryId: string) => Promise<void>
  updateSummary: (summaryId: string, summary: string) => Promise<void>
  setLanguage: (language: string) => void
}

export const useSchemaSummaries = () => {
  const context = React.useContext(SchemaSummariesContext)
  if (!context) {
    throw new Error('useSchemaSummaries must be used within SchemaSummariesProvider')
  }
  return context
}

export const SchemaSummariesProvider: React.FC<{
  children: React.ReactNode
  docId: string
}> = ({ children, docId }) => {
  const [state, setState] = useState<SchemaSummariesState>({ summaries: {} })

  const generateSummary = useCallback(async (paragraphId: string, text: string, language: string) => {
    const summaryId = `${docId}-${paragraphId}`
    setState(prev => ({
      summaries: {
        ...prev.summaries,
        [summaryId]: {
          id: summaryId,
          docId,
          paragraphId,
          from: 0,
          to: 0,
          summary: '',
          createdAt: new Date(),
          updatedAt: new Date(),
          status: 'generating',
          language,
        }
      }
    }))

    setTimeout(() => {
      setState(prev => ({
        summaries: {
          ...prev.summaries,
          [summaryId]: {
            ...prev.summaries[summaryId]!,
            summary: `Summary for: ${text.slice(0, 50)}...`,
            updatedAt: new Date(),
            status: 'completed' as const,
          }
        }
      }))
    }, 1000)
  }, [docId])

  const regenerateSummary = useCallback(async (summaryId: string) => {
    setState(prev => ({
      summaries: {
        ...prev.summaries,
        [summaryId]: {
          ...prev.summaries[summaryId]!,
          status: 'generating' as const,
        }
      }
    }))

    setTimeout(() => {
      setState(prev => ({
        summaries: {
          ...prev.summaries,
          [summaryId]: {
            ...prev.summaries[summaryId]!,
            updatedAt: new Date(),
            status: 'completed' as const,
          }
        }
      }))
    }, 1000)
  }, [])

  const deleteSummary = useCallback(async (summaryId: string) => {
    setState(prev => {
      const summaries = { ...prev.summaries }
      delete summaries[summaryId]
      return { summaries }
    })
  }, [])

  const updateSummary = useCallback(async (summaryId: string, summary: string) => {
    setState(prev => ({
      summaries: {
        ...prev.summaries,
        [summaryId]: {
          ...prev.summaries[summaryId]!,
          summary,
          updatedAt: new Date(),
          status: 'completed' as const,
        }
      }
    }))
  }, [])

  const setLanguage = useCallback((language: string) => {
  }, [])

  const actions = {
    generateSummary,
    regenerateSummary,
    deleteSummary,
    updateSummary,
    setLanguage,
  }

  return (
    <SchemaSummariesContext.Provider value={{ state, actions }}>
      {children}
    </SchemaSummariesContext.Provider>
  )
}
