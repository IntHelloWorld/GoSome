import React, { createContext, useContext } from 'react'
import { useProjectBlocks } from './project-blocks-context'
import { useComposerCommands } from '../hooks/use-composer-commands'
import { useComposerSourceSync } from '../hooks/use-composer-source-sync'

type ComposerCommandsContextValue = ReturnType<typeof useComposerCommands>

const ComposerCommandsContext =
  createContext<ComposerCommandsContextValue | null>(null)

export const ComposerCommandsProvider: React.FC<{
  children: React.ReactNode
}> = ({ children }) => {
  const {
    document,
    buildDocumentFromExtractions,
    updateBlock,
    clearBlockPatch,
    saveParagraphSummary,
    deleteSummaryInDoc,
    createSummary,
    migrateSummariesToDoc,
    reloadSummaries,
  } = useProjectBlocks()
  const { applyMutation, applyMoveIntent } = useComposerSourceSync(document)
  const value = useComposerCommands({
    document,
    buildDocumentFromExtractions,
    applyMutation,
    applyMoveIntent,
    updateBlock,
    clearBlockPatch,
    saveParagraphSummary,
    deleteSummaryInDoc,
    createSummary,
    migrateSummariesToDoc,
    refetchSummaries: reloadSummaries,
  })

  return (
    <ComposerCommandsContext.Provider value={value}>
      {children}
    </ComposerCommandsContext.Provider>
  )
}

export function useComposerCommandsContext() {
  const context = useContext(ComposerCommandsContext)

  if (!context) {
    throw new Error(
      'useComposerCommandsContext must be used within ComposerCommandsProvider'
    )
  }

  return context
}
