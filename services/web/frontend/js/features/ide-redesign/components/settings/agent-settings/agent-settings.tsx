import { useCallback } from 'react'
import { useAgentSettings } from '@/features/agent/hooks/use-agent-settings'
import {
  AGENT_LANGUAGE_OPTIONS,
  AGENT_MODE_OPTIONS,
  AGENT_MODEL_OPTIONS,
  AGENT_PERMISSION_MODE_OPTIONS,
  type AgentLanguage,
} from '@/features/agent/settings/agent-settings'
import type {
  AgentMode,
  AgentPermissionMode,
} from '@/features/agent/types/agent'
import DropdownSetting from '../dropdown-setting'

export default function AgentSettings() {
  const {
    defaultModel,
    defaultMode,
    defaultPermissionMode,
    summaryLanguage,
    bodyLanguage,
    setSettings,
  } = useAgentSettings()

  const setDefaultModel = useCallback(
    (value: string) => setSettings({ defaultModel: value }),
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

  return (
    <>
      <DropdownSetting
        id="agentDefaultModel"
        label="Default model"
        description="The model Agent uses for new turns unless changed in the Agent panel."
        options={AGENT_MODEL_OPTIONS}
        onChange={setDefaultModel}
        value={defaultModel}
      />
      <DropdownSetting
        id="agentDefaultMode"
        label="Default mode"
        description="The Agent mode selected for new Agent sessions."
        options={AGENT_MODE_OPTIONS}
        onChange={setDefaultMode}
        value={defaultMode}
      />
      <DropdownSetting
        id="agentDefaultAccessMode"
        label="Default access mode"
        description="The review behavior selected for new Agent sessions."
        options={AGENT_PERMISSION_MODE_OPTIONS}
        onChange={setDefaultPermissionMode}
        value={defaultPermissionMode}
      />
      <DropdownSetting
        id="agentSummaryLanguage"
        label="Summary language"
        description="The default language for Composer summaries written by Agent."
        options={AGENT_LANGUAGE_OPTIONS}
        onChange={setSummaryLanguage}
        value={summaryLanguage}
      />
      <DropdownSetting
        id="agentBodyLanguage"
        label="Body language"
        description="The default language for manuscript prose written by Agent."
        options={AGENT_LANGUAGE_OPTIONS}
        onChange={setBodyLanguage}
        value={bodyLanguage}
      />
    </>
  )
}
