import React, { useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { useAiConfig } from '@/features/schema-panel/hooks/use-ai-config'
import DropdownSetting from '../dropdown-setting'
import type { Option } from '../dropdown-setting'

const PRESET_MODELS: Option<string>[] = [
  { value: 'gpt-5.4', label: 'GPT-5.4' },
  { value: 'gpt-5.5', label: 'GPT-5.5' },
]

const DEFAULT_MODEL = 'gpt-5.4'

export default function AiModelSetting() {
  const { t } = useTranslation()
  const { model, setConfig } = useAiConfig()
  const selectedModel = PRESET_MODELS.some(option => option.value === model)
    ? model
    : DEFAULT_MODEL

  const handleModelChange = useCallback(
    (newModel: string) => {
      setConfig({ model: newModel })
    },
    [setConfig]
  )

  return (
    <DropdownSetting
      id="ai-model"
      label={t('ai_model')}
      description={t('ai_model_description')}
      options={PRESET_MODELS}
      onChange={handleModelChange}
      value={selectedModel}
      width="wide"
    />
  )
}
