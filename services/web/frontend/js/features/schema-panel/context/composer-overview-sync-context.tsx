import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from 'react'

interface ComposerOverviewFocusRequest {
  targetId: string
  nonce: number
}

interface ComposerOverviewSyncState {
  activeTargetId: string | null
  setActiveTargetId: (targetId: string | null) => void
  focusRequest: ComposerOverviewFocusRequest | null
  requestFocusTarget: (targetId: string) => void
  composerSyncAvailable: boolean
  setComposerSyncAvailable: (available: boolean) => void
}

const ComposerOverviewSyncContext =
  createContext<ComposerOverviewSyncState | null>(null)

export const ComposerOverviewSyncProvider: React.FC<{
  children: React.ReactNode
}> = ({ children }) => {
  const [activeTargetId, setActiveTargetId] = useState<string | null>(null)
  const [focusRequest, setFocusRequest] =
    useState<ComposerOverviewFocusRequest | null>(null)
  const [composerSyncAvailable, setComposerSyncAvailable] = useState(false)

  const requestFocusTarget = useCallback((targetId: string) => {
    setFocusRequest(current => ({
      targetId,
      nonce: (current?.nonce ?? 0) + 1,
    }))
  }, [])

  const value = useMemo(
    () => ({
      activeTargetId,
      setActiveTargetId,
      focusRequest,
      requestFocusTarget,
      composerSyncAvailable,
      setComposerSyncAvailable,
    }),
    [
      activeTargetId,
      composerSyncAvailable,
      focusRequest,
      requestFocusTarget,
      setComposerSyncAvailable,
    ]
  )

  return (
    <ComposerOverviewSyncContext.Provider value={value}>
      {children}
    </ComposerOverviewSyncContext.Provider>
  )
}

export function useComposerOverviewSync() {
  const context = useContext(ComposerOverviewSyncContext)
  if (!context) {
    throw new Error(
      'useComposerOverviewSync must be used within ComposerOverviewSyncProvider'
    )
  }
  return context
}
