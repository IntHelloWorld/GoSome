import type { AgentMode, AgentPermissionMode } from '../types/agent'

export type AgentLanguage = 'zh' | 'en'

export type AgentSettings = {
  defaultModel: string
  defaultMode: AgentMode
  defaultPermissionMode: AgentPermissionMode
  summaryLanguage: AgentLanguage
  bodyLanguage: AgentLanguage
}

export const AGENT_MODEL_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'gpt-5.4', label: 'GPT-5.4' },
  { value: 'gpt-5.5', label: 'GPT-5.5' },
]

export const AGENT_MODE_OPTIONS: Array<{ value: AgentMode; label: string }> = [
  { value: 'reader', label: 'Reader' },
  { value: 'writer', label: 'Writer' },
  { value: 'composer', label: 'Composer' },
  { value: 'compile', label: 'Compile' },
]

export const AGENT_PERMISSION_MODE_OPTIONS: Array<{
  value: AgentPermissionMode
  label: string
}> = [
  { value: 'interactive', label: 'Interactive' },
  { value: 'autonomous', label: 'Autonomous' },
]

export const AGENT_LANGUAGE_OPTIONS: Array<{
  value: AgentLanguage
  label: string
}> = [
  { value: 'zh', label: 'Chinese' },
  { value: 'en', label: 'English' },
]

export const DEFAULT_AGENT_SETTINGS: AgentSettings = {
  defaultModel: 'gpt-5.4',
  defaultMode: 'writer',
  defaultPermissionMode: 'autonomous',
  summaryLanguage: 'zh',
  bodyLanguage: 'en',
}

export const AGENT_SETTINGS_STORAGE_KEYS = {
  defaultModel: 'agent-default-model',
  defaultMode: 'agent-default-mode',
  defaultPermissionMode: 'agent-default-access-mode',
  summaryLanguage: 'agent-summary-language',
  bodyLanguage: 'agent-body-language',
  legacyModel: 'schema-panel-ai-model',
} as const

const AGENT_MODEL_VALUES = new Set(
  AGENT_MODEL_OPTIONS.map(option => option.value)
)
const AGENT_MODE_VALUES = new Set(
  AGENT_MODE_OPTIONS.map(option => option.value)
)
const AGENT_PERMISSION_MODE_VALUES = new Set(
  AGENT_PERMISSION_MODE_OPTIONS.map(option => option.value)
)
const AGENT_LANGUAGE_VALUES = new Set(
  AGENT_LANGUAGE_OPTIONS.map(option => option.value)
)

function readStoredValue<T extends string>(
  key: string,
  values: Set<T>,
  defaultValue: T
) {
  const storedValue = window.localStorage.getItem(key)
  return storedValue && values.has(storedValue as T)
    ? (storedValue as T)
    : defaultValue
}

export function readStoredAgentSettings(): AgentSettings {
  if (typeof window === 'undefined') {
    return DEFAULT_AGENT_SETTINGS
  }

  const storedModel =
    window.localStorage.getItem(AGENT_SETTINGS_STORAGE_KEYS.defaultModel) ??
    window.localStorage.getItem(AGENT_SETTINGS_STORAGE_KEYS.legacyModel)

  return {
    defaultModel:
      storedModel && AGENT_MODEL_VALUES.has(storedModel)
        ? storedModel
        : DEFAULT_AGENT_SETTINGS.defaultModel,
    defaultMode: readStoredValue(
      AGENT_SETTINGS_STORAGE_KEYS.defaultMode,
      AGENT_MODE_VALUES,
      DEFAULT_AGENT_SETTINGS.defaultMode
    ),
    defaultPermissionMode: readStoredValue(
      AGENT_SETTINGS_STORAGE_KEYS.defaultPermissionMode,
      AGENT_PERMISSION_MODE_VALUES,
      DEFAULT_AGENT_SETTINGS.defaultPermissionMode
    ),
    summaryLanguage: readStoredValue(
      AGENT_SETTINGS_STORAGE_KEYS.summaryLanguage,
      AGENT_LANGUAGE_VALUES,
      DEFAULT_AGENT_SETTINGS.summaryLanguage
    ),
    bodyLanguage: readStoredValue(
      AGENT_SETTINGS_STORAGE_KEYS.bodyLanguage,
      AGENT_LANGUAGE_VALUES,
      DEFAULT_AGENT_SETTINGS.bodyLanguage
    ),
  }
}

export function writeStoredAgentSettings(settings: Partial<AgentSettings>) {
  if (settings.defaultModel !== undefined) {
    window.localStorage.setItem(
      AGENT_SETTINGS_STORAGE_KEYS.defaultModel,
      AGENT_MODEL_VALUES.has(settings.defaultModel)
        ? settings.defaultModel
        : DEFAULT_AGENT_SETTINGS.defaultModel
    )
  }

  if (settings.defaultMode !== undefined) {
    window.localStorage.setItem(
      AGENT_SETTINGS_STORAGE_KEYS.defaultMode,
      AGENT_MODE_VALUES.has(settings.defaultMode)
        ? settings.defaultMode
        : DEFAULT_AGENT_SETTINGS.defaultMode
    )
  }

  if (settings.defaultPermissionMode !== undefined) {
    window.localStorage.setItem(
      AGENT_SETTINGS_STORAGE_KEYS.defaultPermissionMode,
      AGENT_PERMISSION_MODE_VALUES.has(settings.defaultPermissionMode)
        ? settings.defaultPermissionMode
        : DEFAULT_AGENT_SETTINGS.defaultPermissionMode
    )
  }

  if (settings.summaryLanguage !== undefined) {
    window.localStorage.setItem(
      AGENT_SETTINGS_STORAGE_KEYS.summaryLanguage,
      AGENT_LANGUAGE_VALUES.has(settings.summaryLanguage)
        ? settings.summaryLanguage
        : DEFAULT_AGENT_SETTINGS.summaryLanguage
    )
  }

  if (settings.bodyLanguage !== undefined) {
    window.localStorage.setItem(
      AGENT_SETTINGS_STORAGE_KEYS.bodyLanguage,
      AGENT_LANGUAGE_VALUES.has(settings.bodyLanguage)
        ? settings.bodyLanguage
        : DEFAULT_AGENT_SETTINGS.bodyLanguage
    )
  }
}
