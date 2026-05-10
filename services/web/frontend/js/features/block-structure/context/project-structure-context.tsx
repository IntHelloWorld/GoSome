import React, {
  createContext,
  useContext,
  useEffect,
  useState,
} from 'react'
import type { EditorView } from '@codemirror/view'
import { useCodeMirrorViewContext } from '@/features/source-editor/components/codemirror-context'
import { useProjectStructure } from '../hooks/use-project-structure'

type ProjectStructureContextValue = ReturnType<typeof useProjectStructure>
type ProjectStructureBridgeValue = ProjectStructureContextValue | null

const ProjectStructureContext = createContext<
  ProjectStructureContextValue | undefined
>(undefined)
const ProjectStructureBridgeContext = createContext<
  ((value: ProjectStructureBridgeValue) => void) | undefined
>(undefined)

export const ProjectStructureProvider: React.FC<{
  children: React.ReactNode
}> = ({ children }) => {
  const baseValue = useProjectStructure(null)
  const [bridgeValue, setBridgeValue] =
    useState<ProjectStructureBridgeValue>(null)
  const value = bridgeValue ?? baseValue

  return (
    <ProjectStructureBridgeContext.Provider value={setBridgeValue}>
      <ProjectStructureContext.Provider value={value}>
        {children}
      </ProjectStructureContext.Provider>
    </ProjectStructureBridgeContext.Provider>
  )
}

export const ProjectStructureSyncBridge: React.FC<{
  activationKey?: unknown
  view?: EditorView | null
}> = ({ activationKey, view }) => {
  const contextView = useCodeMirrorViewContext()
  const syncBridge = useContext(ProjectStructureBridgeContext)
  const structure = useProjectStructure(view ?? contextView, activationKey)

  useEffect(() => {
    syncBridge?.(structure)
  }, [syncBridge, structure])

  useEffect(() => {
    return () => {
      syncBridge?.(null)
    }
  }, [syncBridge])

  return null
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
