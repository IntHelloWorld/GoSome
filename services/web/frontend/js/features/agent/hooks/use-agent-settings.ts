import { useCallback, useMemo, useSyncExternalStore } from 'react'
import {
  AGENT_SETTINGS_STORAGE_KEYS,
  type AgentSettings,
  readStoredAgentSettings,
  writeStoredAgentSettings,
} from '../settings/agent-settings'

type AgentSettingsContextValue = AgentSettings & {
  setSettings: (settings: Partial<AgentSettings>) => void
}

let agentSettingsVersion = 0
let storageListenerAttached = false
const listeners = new Set<() => void>()
const storageKeys = new Set<string>(Object.values(AGENT_SETTINGS_STORAGE_KEYS))

function emitAgentSettingsChange() {
  agentSettingsVersion += 1
  listeners.forEach(listener => listener())
}

function subscribeToAgentSettings(listener: () => void) {
  listeners.add(listener)

  if (!storageListenerAttached) {
    window.addEventListener('storage', event => {
      if (event.key && storageKeys.has(event.key)) {
        emitAgentSettingsChange()
      }
    })
    storageListenerAttached = true
  }

  return () => {
    listeners.delete(listener)
  }
}

function getAgentSettingsVersion() {
  return agentSettingsVersion
}

function getServerAgentSettingsVersion() {
  return 0
}

export function useAgentSettings(): AgentSettingsContextValue {
  useSyncExternalStore(
    subscribeToAgentSettings,
    getAgentSettingsVersion,
    getServerAgentSettingsVersion
  )

  const setSettings = useCallback((settings: Partial<AgentSettings>) => {
    writeStoredAgentSettings(settings)
    emitAgentSettingsChange()
  }, [])
  const settings = readStoredAgentSettings()

  return useMemo(
    () => ({
      ...settings,
      setSettings,
    }),
    [
      settings.defaultModelId,
      settings.defaultMode,
      settings.defaultPermissionMode,
      settings.summaryLanguage,
      settings.bodyLanguage,
      setSettings,
    ]
  )
}
