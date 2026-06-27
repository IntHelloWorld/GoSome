import { useCallback, useSyncExternalStore } from 'react'

interface AiConfig {
  model: string
  setConfig: (config: Partial<Omit<AiConfig, 'setConfig'>>) => void
}

const AI_MODEL_OPTIONS = new Set(['gpt-5.4', 'gpt-5.5'])
const DEFAULT_AI_MODEL = 'gpt-5.4'

// localStorage keys
export const AI_CONFIG_STORAGE_KEYS = {
  model: 'schema-panel-ai-model',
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
      if (event.key === AI_CONFIG_STORAGE_KEYS.model) {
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
  const storedModel = localStorage.getItem(AI_CONFIG_STORAGE_KEYS.model)

  return {
    model: storedModel
      ? AI_MODEL_OPTIONS.has(storedModel)
        ? storedModel
        : DEFAULT_AI_MODEL
      : null,
  }
}

function writeAiConfig(config: Partial<Omit<AiConfig, 'setConfig'>>) {
  if (config.model !== undefined) {
    localStorage.setItem(
      AI_CONFIG_STORAGE_KEYS.model,
      AI_MODEL_OPTIONS.has(config.model) ? config.model : DEFAULT_AI_MODEL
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
  const storedAiConfig = readStoredAiConfig()

  return {
    model: storedAiConfig.model || DEFAULT_AI_MODEL,
    setConfig,
  }
}
