import React, { useEffect, useState, useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { useAiConfig } from '@/features/schema-panel/hooks/use-ai-config'
import Setting from '../setting'
import OLFormControl from '@/shared/components/ol/ol-form-control'

const DEFAULT_BASE_URL = 'https://api.openai.com/v1'

export default function AiBaseUrlSetting() {
  const { t } = useTranslation()
  const { baseUrl, setConfig } = useAiConfig()

  const [localValue, setLocalValue] = useState(baseUrl || DEFAULT_BASE_URL)

  useEffect(() => {
    setLocalValue(baseUrl || DEFAULT_BASE_URL)
  }, [baseUrl])

  const handleChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const newValue = e.target.value || DEFAULT_BASE_URL
    setLocalValue(newValue)
    setConfig({ baseUrl: newValue })
  }, [setConfig])

  return (
    <Setting
      controlId="ai-base-url"
      label={t('ai_base_url')}
      description={t('ai_base_url_description')}
    >
      <OLFormControl
        id="ai-base-url"
        type="url"
        value={localValue}
        onChange={handleChange}
        placeholder={DEFAULT_BASE_URL}
        size="sm"
        className="ide-dropdown-setting ide-dropdown-setting-wide"
      />
    </Setting>
  )
}
