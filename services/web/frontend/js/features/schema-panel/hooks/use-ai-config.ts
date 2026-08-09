import { useCallback, useSyncExternalStore } from 'react'
import { normalizeAiModelId } from '@/features/agent/settings/agent-settings'

interface AiConfig {
  modelId: string
  setConfig: (config: Partial<Omit<AiConfig, 'setConfig'>>) => void
}

export const AI_CONFIG_STORAGE_KEYS = {
  modelId: 'schema-panel-ai-model',
} as const

let aiConfigVersion = 0
let storageListenerAttached = false
const listeners = new Set<() => void>()

function emitAiConfigChange() {
  aiConfigVersion += 1
  listeners.forEach(listener => listener())
}

function subscribeToAiConfig(listener: () => void) {
  listeners.add(listener)

  if (!storageListenerAttached) {
    window.addEventListener('storage', event => {
      if (event.key === AI_CONFIG_STORAGE_KEYS.modelId) {
        emitAiConfigChange()
      }
    })
    storageListenerAttached = true
  }

  return () => {
    listeners.delete(listener)
  }
}

function getAiConfigVersion() {
  return aiConfigVersion
}

function getServerAiConfigVersion() {
  return 0
}

export function readStoredAiConfig() {
  const storedModelId = localStorage.getItem(AI_CONFIG_STORAGE_KEYS.modelId)
  const modelId = normalizeAiModelId(storedModelId)
  if (storedModelId !== modelId) {
    localStorage.setItem(AI_CONFIG_STORAGE_KEYS.modelId, modelId)
  }
  return { modelId }
}

function writeAiConfig(config: Partial<Omit<AiConfig, 'setConfig'>>) {
  if (config.modelId !== undefined) {
    localStorage.setItem(
      AI_CONFIG_STORAGE_KEYS.modelId,
      normalizeAiModelId(config.modelId)
    )
  }

  emitAiConfigChange()
}

export function useAiConfig(): AiConfig {
  useSyncExternalStore(
    subscribeToAiConfig,
    getAiConfigVersion,
    getServerAiConfigVersion
  )

  const setConfig = useCallback(
    (config: Partial<Omit<AiConfig, 'setConfig'>>) => {
      writeAiConfig(config)
    },
    []
  )

  return {
    modelId: readStoredAiConfig().modelId,
    setConfig,
  }
}
