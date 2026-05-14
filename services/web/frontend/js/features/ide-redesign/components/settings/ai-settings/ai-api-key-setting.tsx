import React, { useEffect, useState, useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { useAiConfig } from '@/features/schema-panel/hooks/use-ai-config'
import Setting from '../setting'
import OLFormControl from '@/shared/components/ol/ol-form-control'
import OLButton from '@/shared/components/ol/ol-button'
import MaterialIcon from '@/shared/components/material-icon'

export default function AiApiKeySetting() {
  const { t } = useTranslation()
  const { apiKey, setConfig } = useAiConfig()

  const [localValue, setLocalValue] = useState(apiKey || '')
  const [isVisible, setIsVisible] = useState(false)

  useEffect(() => {
    setLocalValue(apiKey || '')
  }, [apiKey])

  const handleChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    setLocalValue(e.target.value)
  }, [])

  const handleBlur = useCallback(() => {
    if (localValue) {
      setConfig({ apiKey: localValue })
    } else {
      setConfig({ apiKey: null })
    }
  }, [localValue, setConfig])

  const handleClear = useCallback(() => {
    setLocalValue('')
    setConfig({ apiKey: null })
  }, [setConfig])

  const toggleVisibility = useCallback(() => {
    setIsVisible(prev => !prev)
  }, [])

  return (
    <div className="ai-api-key-setting">
      <Setting
        controlId="ai-api-key"
        label={t('ai_api_key')}
        description={t('ai_api_key_description')}
      >
        <div className="ide-setting-input-group">
          <OLFormControl
            id="ai-api-key"
            type={isVisible ? 'text' : 'password'}
            value={localValue}
            onChange={handleChange}
            onBlur={handleBlur}
            placeholder={t('ai_api_key_placeholder')}
            size="sm"
            className="ide-dropdown-setting ide-dropdown-setting-wide"
          />
          <div className="ide-setting-input-actions">
            <OLButton
              variant="ghost"
              size="sm"
              onClick={toggleVisibility}
              type="button"
              aria-label={isVisible ? t('ai_api_key_hide') : t('ai_api_key_show')}
            >
              <MaterialIcon type={isVisible ? 'visibility_off' : 'visibility'} />
            </OLButton>
            {localValue && (
              <OLButton
                variant="ghost"
                size="sm"
                onClick={handleClear}
                type="button"
                aria-label={t('ai_api_key_clear')}
              >
                <MaterialIcon type="close" />
              </OLButton>
            )}
          </div>
        </div>
      </Setting>

      {apiKey && (
        <div className="ai-api-key-setting__status ai-api-key-setting__status--saved">
          <MaterialIcon type="check_circle" />
          <span>{t('ai_api_key_saved')}</span>
        </div>
      )}
    </div>
  )
}
