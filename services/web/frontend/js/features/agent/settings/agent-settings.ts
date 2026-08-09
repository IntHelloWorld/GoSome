import type { TFunction } from 'i18next'
import getMeta from '@/utils/meta'
import type { AgentMode, AgentPermissionMode } from '../types/agent'

export type AgentLanguage = 'zh' | 'en'

export const DEFAULT_AGENT_SESSION_TITLE = 'New session'

export type AgentSettings = {
  defaultModelId: string
  defaultMode: AgentMode
  defaultPermissionMode: AgentPermissionMode
  summaryLanguage: AgentLanguage
  bodyLanguage: AgentLanguage
}

export const AGENT_MODE_OPTIONS: Array<{
  value: AgentMode
  labelKey: string
}> = [
  { value: 'reader', labelKey: 'agent_mode_reader' },
  { value: 'writer', labelKey: 'agent_mode_writer' },
  { value: 'composer', labelKey: 'agent_mode_composer' },
  { value: 'compile', labelKey: 'agent_mode_compile' },
]

export const AGENT_PERMISSION_MODE_OPTIONS: Array<{
  value: AgentPermissionMode
  labelKey: string
}> = [
  { value: 'interactive', labelKey: 'agent_access_interactive' },
  { value: 'autonomous', labelKey: 'agent_access_autonomous' },
]

export const AGENT_LANGUAGE_OPTIONS: Array<{
  value: AgentLanguage
  labelKey: string
}> = [
  { value: 'zh', labelKey: 'zh-CN' },
  { value: 'en', labelKey: 'en' },
]

export const AGENT_SETTINGS_STORAGE_KEYS = {
  defaultModelId: 'agent-default-model',
  defaultMode: 'agent-default-mode',
  defaultPermissionMode: 'agent-default-access-mode',
  summaryLanguage: 'agent-summary-language',
  bodyLanguage: 'agent-body-language',
  legacyModel: 'schema-panel-ai-model',
} as const

const LEGACY_MODEL_IDS: Record<string, string> = {
  'gpt-5.4': 'openai_primary',
  'gpt-5.5': 'openai_primary',
}

const AGENT_MODE_VALUES = new Set(
  AGENT_MODE_OPTIONS.map(option => option.value)
)
const AGENT_PERMISSION_MODE_VALUES = new Set(
  AGENT_PERMISSION_MODE_OPTIONS.map(option => option.value)
)
const AGENT_LANGUAGE_VALUES = new Set(
  AGENT_LANGUAGE_OPTIONS.map(option => option.value)
)

export function getServerAiConfig() {
  return getMeta('ol-aiConfig')
}

export function getAgentModelOptions(t: TFunction) {
  return getServerAiConfig().modelIds.map(id => ({
    value: id,
    label: t(`agent_model_${id}`),
  }))
}

function getDefaultAgentSettings(): AgentSettings {
  return {
    defaultModelId: getServerAiConfig().defaultModelId,
    defaultMode: 'writer',
    defaultPermissionMode: 'autonomous',
    summaryLanguage: 'zh',
    bodyLanguage: 'en',
  }
}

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

export function normalizeAiModelId(storedValue: string | null) {
  const { defaultModelId, modelIds } = getServerAiConfig()
  if (!storedValue) {
    return defaultModelId
  }
  if (modelIds.includes(storedValue)) {
    return storedValue
  }

  const migratedModelId = LEGACY_MODEL_IDS[storedValue]
  return migratedModelId && modelIds.includes(migratedModelId)
    ? migratedModelId
    : defaultModelId
}

export function readStoredAgentSettings(): AgentSettings {
  const defaults = getDefaultAgentSettings()
  const storedDefaultModelId = window.localStorage.getItem(
    AGENT_SETTINGS_STORAGE_KEYS.defaultModelId
  )
  const storedModelId =
    storedDefaultModelId ??
    window.localStorage.getItem(AGENT_SETTINGS_STORAGE_KEYS.legacyModel)
  const defaultModelId = normalizeAiModelId(storedModelId)

  if (storedDefaultModelId !== defaultModelId) {
    window.localStorage.setItem(
      AGENT_SETTINGS_STORAGE_KEYS.defaultModelId,
      defaultModelId
    )
  }
  window.localStorage.removeItem(AGENT_SETTINGS_STORAGE_KEYS.legacyModel)

  return {
    defaultModelId,
    defaultMode: readStoredValue(
      AGENT_SETTINGS_STORAGE_KEYS.defaultMode,
      AGENT_MODE_VALUES,
      defaults.defaultMode
    ),
    defaultPermissionMode: readStoredValue(
      AGENT_SETTINGS_STORAGE_KEYS.defaultPermissionMode,
      AGENT_PERMISSION_MODE_VALUES,
      defaults.defaultPermissionMode
    ),
    summaryLanguage: readStoredValue(
      AGENT_SETTINGS_STORAGE_KEYS.summaryLanguage,
      AGENT_LANGUAGE_VALUES,
      defaults.summaryLanguage
    ),
    bodyLanguage: readStoredValue(
      AGENT_SETTINGS_STORAGE_KEYS.bodyLanguage,
      AGENT_LANGUAGE_VALUES,
      defaults.bodyLanguage
    ),
  }
}

export function writeStoredAgentSettings(settings: Partial<AgentSettings>) {
  const defaults = getDefaultAgentSettings()
  const modelIds = new Set(getServerAiConfig().modelIds)

  if (settings.defaultModelId !== undefined) {
    window.localStorage.setItem(
      AGENT_SETTINGS_STORAGE_KEYS.defaultModelId,
      modelIds.has(settings.defaultModelId)
        ? settings.defaultModelId
        : defaults.defaultModelId
    )
  }

  if (settings.defaultMode !== undefined) {
    window.localStorage.setItem(
      AGENT_SETTINGS_STORAGE_KEYS.defaultMode,
      AGENT_MODE_VALUES.has(settings.defaultMode)
        ? settings.defaultMode
        : defaults.defaultMode
    )
  }

  if (settings.defaultPermissionMode !== undefined) {
    window.localStorage.setItem(
      AGENT_SETTINGS_STORAGE_KEYS.defaultPermissionMode,
      AGENT_PERMISSION_MODE_VALUES.has(settings.defaultPermissionMode)
        ? settings.defaultPermissionMode
        : defaults.defaultPermissionMode
    )
  }

  if (settings.summaryLanguage !== undefined) {
    window.localStorage.setItem(
      AGENT_SETTINGS_STORAGE_KEYS.summaryLanguage,
      AGENT_LANGUAGE_VALUES.has(settings.summaryLanguage)
        ? settings.summaryLanguage
        : defaults.summaryLanguage
    )
  }

  if (settings.bodyLanguage !== undefined) {
    window.localStorage.setItem(
      AGENT_SETTINGS_STORAGE_KEYS.bodyLanguage,
      AGENT_LANGUAGE_VALUES.has(settings.bodyLanguage)
        ? settings.bodyLanguage
        : defaults.bodyLanguage
    )
  }
}
