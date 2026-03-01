import React, { useState, useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { useAiConfig } from '@/features/schema-panel/hooks/use-ai-config'
import Setting from '../setting'
import OLFormControl from '@/shared/components/ol/ol-form-control'
import OLButton from '@/shared/components/ol/ol-button'
import OLFormFeedback from '@/shared/components/ol/ol-form-feedback'
import MaterialIcon from '@/shared/components/material-icon'

export default function AiApiKeySetting() {
  const { t } = useTranslation()
  const { apiKey, setConfig } = useAiConfig()
  
  const [localValue, setLocalValue] = useState(apiKey || '')
  const [isVisible, setIsVisible] = useState(false)
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<{
    success: boolean
    message: string
  } | null>(null)

  const handleChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    setLocalValue(e.target.value)
    setTestResult(null)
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
    setTestResult(null)
  }, [setConfig])

  const toggleVisibility = useCallback(() => {
    setIsVisible(prev => !prev)
  }, [])

  const testConnection = useCallback(async () => {
    if (!localValue) {
      setTestResult({
        success: false,
        message: t('ai_api_key_test_no_key'),
      })
      return
    }

    setTesting(true)
    setTestResult(null)

    try {
      const baseUrl =
        localStorage.getItem('schema-panel-ai-base-url') ||
        'https://api.openai.com/v1'

      const response = await fetch(`${baseUrl}/models`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${localValue}`,
          'Content-Type': 'application/json',
        },
      })

      if (response.ok) {
        setTestResult({
          success: true,
          message: t('ai_api_key_test_success'),
        })
      } else {
        const errorData = await response.json().catch(() => ({}))
        setTestResult({
          success: false,
          message:
            errorData.error?.message ||
            t('ai_api_key_test_failed_status', { status: response.status }),
        })
      }
    } catch (error) {
      setTestResult({
        success: false,
        message:
          error instanceof Error
            ? t('ai_api_key_test_failed_error', { error: error.message })
            : t('ai_api_key_test_failed_unknown'),
      })
    } finally {
      setTesting(false)
    }
  }, [localValue, t])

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
      
      <div className="ai-api-key-setting__actions">
        <OLButton
          variant="outline-secondary"
          size="sm"
          onClick={testConnection}
          disabled={testing || !localValue}
          className="ai-api-key-setting__test-btn"
        >
          {testing ? (
            <>
              <MaterialIcon type="refresh" className="spin-icon" />
              {t('ai_api_key_testing')}
            </>
          ) : (
            <>
              <MaterialIcon type="science" />
              {t('ai_api_key_test_connection')}
            </>
          )}
        </OLButton>
      </div>

      {testResult && (
        <OLFormFeedback type={testResult.success ? 'valid' : 'invalid'}>
          {testResult.message}
        </OLFormFeedback>
      )}

      {apiKey && !testResult && (
        <div className="ai-api-key-setting__status ai-api-key-setting__status--saved">
          <MaterialIcon type="check_circle" />
          <span>{t('ai_api_key_saved')}</span>
        </div>
      )}
    </div>
  )
}
