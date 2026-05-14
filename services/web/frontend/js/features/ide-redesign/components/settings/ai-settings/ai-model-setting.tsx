import React, { useEffect, useState, useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { useAiConfig } from '@/features/schema-panel/hooks/use-ai-config'
import DropdownSetting from '../dropdown-setting'
import type { Option } from '../dropdown-setting'
import OLFormControl from '@/shared/components/ol/ol-form-control'
import Setting from '../setting'

const PRESET_MODELS: Option<string>[] = [
  { value: 'gpt-4o-mini', label: 'GPT-4o Mini (Recommended)' },
  { value: 'gpt-4o', label: 'GPT-4o' },
  { value: 'gpt-4-turbo', label: 'GPT-4 Turbo' },
  { value: 'gpt-3.5-turbo', label: 'GPT-3.5 Turbo' },
]

const CUSTOM_MODEL_KEY = '__custom__'

export default function AiModelSetting() {
  const { t } = useTranslation()
  const { model, setConfig } = useAiConfig()
  
  const [selectedModel, setSelectedModel] = useState<string>(() => {
    const isPreset = PRESET_MODELS.some(m => m.value === model)
    return isPreset ? model : CUSTOM_MODEL_KEY
  })
  const [customModel, setCustomModel] = useState<string>(() => {
    const isPreset = PRESET_MODELS.some(m => m.value === model)
    return isPreset ? '' : model
  })

  useEffect(() => {
    const isPreset = PRESET_MODELS.some(option => option.value === model)
    setSelectedModel(isPreset ? model : CUSTOM_MODEL_KEY)
    setCustomModel(isPreset ? '' : model)
  }, [model])

  const handleModelChange = useCallback(
    (newModel: string) => {
      setSelectedModel(newModel)
      
      if (newModel !== CUSTOM_MODEL_KEY) {
        setConfig({ model: newModel })
        setCustomModel('')
      } else {
        setConfig({ model: '' })
      }
    },
    [setConfig]
  )

  const handleCustomModelChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const newCustomModel = e.target.value
      setCustomModel(newCustomModel)
      setConfig({ model: newCustomModel })
    },
    [setConfig]
  )

  const allOptions: Option<string>[] = [
    ...PRESET_MODELS,
    { value: CUSTOM_MODEL_KEY, label: t('ai_model_custom'), ariaHidden: 'true' },
  ]

  return (
    <>
      <DropdownSetting
        id="ai-model"
        label={t('ai_model')}
        description={t('ai_model_description')}
        options={allOptions}
        onChange={handleModelChange}
        value={selectedModel}
        width="wide"
      />
      
      {selectedModel === CUSTOM_MODEL_KEY && (
        <Setting
          controlId="ai-model-custom"
          label={t('ai_model_custom')}
          description={t('ai_model_custom_description')}
        >
          <OLFormControl
            id="ai-model-custom-input"
            type="text"
            value={customModel}
            onChange={handleCustomModelChange}
            placeholder={t('ai_model_custom_placeholder')}
            size="sm"
            className="ide-dropdown-setting ide-dropdown-setting-wide"
          />
        </Setting>
      )}
    </>
  )
}
