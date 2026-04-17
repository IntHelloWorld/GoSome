import React, { createContext, useContext } from 'react'
import { useCodeMirrorViewContext } from '@/features/source-editor/components/codemirror-context'
import { useProjectStructure } from '../hooks/use-project-structure'

type ProjectStructureContextValue = ReturnType<typeof useProjectStructure>

const ProjectStructureContext = createContext<
  ProjectStructureContextValue | undefined
>(undefined)

export const ProjectStructureProvider: React.FC<{
  children: React.ReactNode
}> = ({ children }) => {
  const view = useCodeMirrorViewContext()
  const value = useProjectStructure(view)

  return (
    <ProjectStructureContext.Provider value={value}>
      {children}
    </ProjectStructureContext.Provider>
  )
}

export function useProjectStructureContext() {
  const context = useContext(ProjectStructureContext)
  if (!context) {
    throw new Error(
      'useProjectStructureContext must be used within ProjectStructureProvider'
    )
  }
  return context
}
