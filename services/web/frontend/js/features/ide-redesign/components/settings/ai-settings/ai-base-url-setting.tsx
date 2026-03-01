import React, { useState, useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { useAiConfig } from '@/features/schema-panel/hooks/use-ai-config'
import Setting from '../setting'
import OLFormControl from '@/shared/components/ol/ol-form-control'
import OLButton from '@/shared/components/ol/ol-button'
import MaterialIcon from '@/shared/components/material-icon'

const DEFAULT_BASE_URL = 'https://api.openai.com/v1'

export default function AiBaseUrlSetting() {
  const { t } = useTranslation()
  const { baseUrl, setConfig } = useAiConfig()
  
  const [localValue, setLocalValue] = useState(baseUrl || DEFAULT_BASE_URL)
  const [isDirty, setIsDirty] = useState(false)

  const handleChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    setLocalValue(e.target.value)
    setIsDirty(true)
  }, [])

  const handleBlur = useCallback(() => {
    if (isDirty) {
      setConfig({ baseUrl: localValue || DEFAULT_BASE_URL })
      setIsDirty(false)
    }
  }, [isDirty, localValue, setConfig])

  const handleReset = useCallback(() => {
    setLocalValue(DEFAULT_BASE_URL)
    setConfig({ baseUrl: DEFAULT_BASE_URL })
    setIsDirty(false)
  }, [setConfig])

  const isDefault = localValue === DEFAULT_BASE_URL

  return (
    <Setting
      controlId="ai-base-url"
      label={t('ai_base_url')}
      description={t('ai_base_url_description')}
    >
      <div className="ide-setting-input-group">
        <OLFormControl
          id="ai-base-url"
          type="url"
          value={localValue}
          onChange={handleChange}
          onBlur={handleBlur}
          placeholder={DEFAULT_BASE_URL}
          size="sm"
          className="ide-dropdown-setting ide-dropdown-setting-wide"
        />
        {!isDefault && (
          <OLButton
            variant="ghost"
            size="sm"
            onClick={handleReset}
            type="button"
            className="ai-setting-reset-btn"
            aria-label={t('ai_base_url_reset')}
          >
            <MaterialIcon type="refresh" />
          </OLButton>
        )}
      </div>
    </Setting>
  )
}
