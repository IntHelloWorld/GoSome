import { useCallback } from 'react'
import { useAgentSettings } from '@/features/agent/hooks/use-agent-settings'
import {
  AGENT_LANGUAGE_OPTIONS,
  AGENT_MODE_OPTIONS,
  AGENT_PERMISSION_MODE_OPTIONS,
  getAgentModelOptions,
  type AgentLanguage,
} from '@/features/agent/settings/agent-settings'
import type {
  AgentMode,
  AgentPermissionMode,
} from '@/features/agent/types/agent'
import DropdownSetting from '../dropdown-setting'
import { useTranslation } from 'react-i18next'

export default function AgentSettings() {
  const { t } = useTranslation()
  const {
    defaultModelId,
    defaultMode,
    defaultPermissionMode,
    summaryLanguage,
    bodyLanguage,
    setSettings,
  } = useAgentSettings()

  const setDefaultModel = useCallback(
    (value: string) => setSettings({ defaultModelId: value }),
    [setSettings]
  )
  const setDefaultMode = useCallback(
    (value: AgentMode) => setSettings({ defaultMode: value }),
    [setSettings]
  )
  const setDefaultPermissionMode = useCallback(
    (value: AgentPermissionMode) =>
      setSettings({ defaultPermissionMode: value }),
    [setSettings]
  )
  const setSummaryLanguage = useCallback(
    (value: AgentLanguage) => setSettings({ summaryLanguage: value }),
    [setSettings]
  )
  const setBodyLanguage = useCallback(
    (value: AgentLanguage) => setSettings({ bodyLanguage: value }),
    [setSettings]
  )
  const modeOptions = AGENT_MODE_OPTIONS.map(option => ({
    ...option,
    label: t(option.labelKey),
  }))
  const permissionModeOptions = AGENT_PERMISSION_MODE_OPTIONS.map(option => ({
    ...option,
    label: t(option.labelKey),
  }))
  const languageOptions = AGENT_LANGUAGE_OPTIONS.map(option => ({
    ...option,
    label: t(option.labelKey),
  }))
  const modelOptions = getAgentModelOptions(t)

  return (
    <>
      <DropdownSetting
        id="agentDefaultModel"
        label={t('agent_settings_default_model')}
        description={t('agent_settings_default_model_description')}
        options={modelOptions}
        onChange={setDefaultModel}
        value={defaultModelId}
      />
      <DropdownSetting
        id="agentDefaultMode"
        label={t('agent_settings_default_mode')}
        description={t('agent_settings_default_mode_description')}
        options={modeOptions}
        onChange={setDefaultMode}
        value={defaultMode}
      />
      <DropdownSetting
        id="agentDefaultAccessMode"
        label={t('agent_settings_default_access')}
        description={t('agent_settings_default_access_description')}
        options={permissionModeOptions}
        onChange={setDefaultPermissionMode}
        value={defaultPermissionMode}
      />
      <DropdownSetting
        id="agentSummaryLanguage"
        label={t('agent_settings_summary_language')}
        description={t('agent_settings_summary_language_description')}
        options={languageOptions}
        onChange={setSummaryLanguage}
        value={summaryLanguage}
      />
      <DropdownSetting
        id="agentBodyLanguage"
        label={t('agent_settings_body_language')}
        description={t('agent_settings_body_language_description')}
        options={languageOptions}
        onChange={setBodyLanguage}
        value={bodyLanguage}
      />
    </>
  )
}
