import { useState, useCallback } from 'react'
import getMeta from '@/utils/meta'

interface AiConfig {
  enabled: boolean
  model: string
  baseUrl: string
  apiKey: string | null
  setConfig: (config: Partial<Omit<AiConfig, 'setConfig'>>) => void
}

// localStorage keys
const STORAGE_KEYS = {
  model: 'schema-panel-ai-model',
  baseUrl: 'schema-panel-ai-base-url',
  apiKey: 'schema-panel-ai-api-key',
} as const

export function useAiConfig(): AiConfig {
  // Get default config from backend settings via meta tags
  const metaConfig = getMeta('ol-aiConfig')
  const defaultEnabled = metaConfig?.enabled ?? false
  const defaultModel = metaConfig?.model ?? 'gpt-4o-mini'
  const defaultBaseUrl = metaConfig?.baseUrl ?? 'https://api.openai.com/v1'

  // Initialize state with localStorage overrides (except apiKey which is always from localStorage)
  const [model, setModel] = useState<string>(() => {
    return localStorage.getItem(STORAGE_KEYS.model) || defaultModel
  })

  const [baseUrl, setBaseUrl] = useState<string>(() => {
    return localStorage.getItem(STORAGE_KEYS.baseUrl) || defaultBaseUrl
  })

  const [apiKey, setApiKey] = useState<string | null>(() => {
    return localStorage.getItem(STORAGE_KEYS.apiKey)
  })

  const setConfig = useCallback(
    (config: Partial<Omit<AiConfig, 'setConfig'>>) => {
      if (config.model !== undefined) {
        setModel(config.model)
        localStorage.setItem(STORAGE_KEYS.model, config.model)
      }

      if (config.baseUrl !== undefined) {
        setBaseUrl(config.baseUrl)
        localStorage.setItem(STORAGE_KEYS.baseUrl, config.baseUrl)
      }

      if (config.apiKey !== undefined) {
        setApiKey(config.apiKey)
        if (config.apiKey !== null) {
          localStorage.setItem(STORAGE_KEYS.apiKey, config.apiKey)
        } else {
          localStorage.removeItem(STORAGE_KEYS.apiKey)
        }
      }
    },
    []
  )

  return {
    enabled: defaultEnabled,
    model,
    baseUrl,
    apiKey,
    setConfig,
  }
}
