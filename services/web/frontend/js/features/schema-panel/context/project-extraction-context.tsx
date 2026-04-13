import React, { createContext, useContext } from 'react'
import { useCodeMirrorViewContext } from '@/features/source-editor/components/codemirror-context'
import { useProjectExtraction } from '../hooks/use-project-extraction'

type ProjectExtractionContextValue = ReturnType<typeof useProjectExtraction>

const ProjectExtractionContext = createContext<
  ProjectExtractionContextValue | undefined
>(undefined)

export const ProjectExtractionProvider: React.FC<{
  children: React.ReactNode
}> = ({ children }) => {
  const view = useCodeMirrorViewContext()
  const value = useProjectExtraction(view)

  return (
    <ProjectExtractionContext.Provider value={value}>
      {children}
    </ProjectExtractionContext.Provider>
  )
}

export function useProjectExtractionContext() {
  const context = useContext(ProjectExtractionContext)
  if (!context) {
    throw new Error(
      'useProjectExtractionContext must be used within ProjectExtractionProvider'
    )
  }
  return context
}
