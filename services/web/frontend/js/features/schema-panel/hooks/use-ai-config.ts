import { useCallback, useSyncExternalStore } from 'react'
import getMeta from '@/utils/meta'

interface AiConfig {
  enabled: boolean
  model: string
  baseUrl: string
  apiKey: string | null
  setConfig: (config: Partial<Omit<AiConfig, 'setConfig'>>) => void
}

// localStorage keys
export const AI_CONFIG_STORAGE_KEYS = {
  model: 'schema-panel-ai-model',
  baseUrl: 'schema-panel-ai-base-url',
  apiKey: 'schema-panel-ai-api-key',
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
      if (
        event.key === AI_CONFIG_STORAGE_KEYS.model ||
        event.key === AI_CONFIG_STORAGE_KEYS.baseUrl ||
        event.key === AI_CONFIG_STORAGE_KEYS.apiKey
      ) {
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
  return {
    model: localStorage.getItem(AI_CONFIG_STORAGE_KEYS.model),
    baseUrl: localStorage.getItem(AI_CONFIG_STORAGE_KEYS.baseUrl),
    apiKey: localStorage.getItem(AI_CONFIG_STORAGE_KEYS.apiKey),
  }
}

function writeAiConfig(config: Partial<Omit<AiConfig, 'setConfig'>>) {
  if (config.model !== undefined) {
    localStorage.setItem(AI_CONFIG_STORAGE_KEYS.model, config.model)
  }

  if (config.baseUrl !== undefined) {
    localStorage.setItem(AI_CONFIG_STORAGE_KEYS.baseUrl, config.baseUrl)
  }

  if (config.apiKey !== undefined) {
    if (config.apiKey !== null) {
      localStorage.setItem(AI_CONFIG_STORAGE_KEYS.apiKey, config.apiKey)
    } else {
      localStorage.removeItem(AI_CONFIG_STORAGE_KEYS.apiKey)
    }
  }

  emitAiConfigChange()
}

export function useAiConfig(): AiConfig {
  useSyncExternalStore(
    subscribeToAiConfig,
    getAiConfigVersion,
    getServerAiConfigVersion
  )

  // Get default config from backend settings via meta tags
  const metaConfig = getMeta('ol-aiConfig')
  const defaultEnabled = metaConfig?.enabled ?? false
  const defaultModel = metaConfig?.model ?? 'gpt-4o-mini'
  const defaultBaseUrl = metaConfig?.baseUrl ?? 'https://api.openai.com/v1'

  const setConfig = useCallback(
    (config: Partial<Omit<AiConfig, 'setConfig'>>) => {
      writeAiConfig(config)
    },
    []
  )
  const storedAiConfig = readStoredAiConfig()

  return {
    enabled: defaultEnabled,
    model: storedAiConfig.model || defaultModel,
    baseUrl: storedAiConfig.baseUrl || defaultBaseUrl,
    apiKey: storedAiConfig.apiKey,
    setConfig,
  }
}
