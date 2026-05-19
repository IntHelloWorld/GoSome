import { useCallback, useSyncExternalStore } from 'react'
import getMeta from '@/utils/meta'

interface AiConfig {
  enabled: boolean
  model: string
  baseUrl: string
  apiKey: string | null
  setConfig: (config: Partial<Omit<AiConfig, 'setConfig'>>) => void
}

const AI_MODEL_OPTIONS = new Set(['gpt-5.4', 'gpt-5.5'])
const DEFAULT_AI_MODEL = 'gpt-5.4'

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
  const storedModel = localStorage.getItem(AI_CONFIG_STORAGE_KEYS.model)

  return {
    model: storedModel
      ? AI_MODEL_OPTIONS.has(storedModel)
        ? storedModel
        : DEFAULT_AI_MODEL
      : null,
    baseUrl: localStorage.getItem(AI_CONFIG_STORAGE_KEYS.baseUrl),
    apiKey: localStorage.getItem(AI_CONFIG_STORAGE_KEYS.apiKey),
  }
}

function writeAiConfig(config: Partial<Omit<AiConfig, 'setConfig'>>) {
  if (config.model !== undefined) {
    localStorage.setItem(
      AI_CONFIG_STORAGE_KEYS.model,
      AI_MODEL_OPTIONS.has(config.model) ? config.model : DEFAULT_AI_MODEL
    )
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
  const defaultModel =
    metaConfig?.model && AI_MODEL_OPTIONS.has(metaConfig.model)
      ? metaConfig.model
      : DEFAULT_AI_MODEL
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
