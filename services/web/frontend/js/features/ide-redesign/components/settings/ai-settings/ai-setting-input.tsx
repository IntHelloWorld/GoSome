import React, { useState, useCallback } from 'react'
import OLFormControl from '@/shared/components/ol/ol-form-control'
import OLFormFeedback from '@/shared/components/ol/ol-form-feedback'
import MaterialIcon from '@/shared/components/material-icon'
import OLButton from '@/shared/components/ol/ol-button'
import { useTranslation } from 'react-i18next'
import Setting from '../setting'

type AiSettingInputProps = {
  id: string
  label: string
  description?: string
  value: string
  onChange: (value: string) => void
  onBlur?: () => void
  placeholder?: string
  type?: 'text' | 'password' | 'url'
  showToggle?: boolean
  showClear?: boolean
  onClear?: () => void
  loading?: boolean
  error?: string | null
  success?: string | null
  width?: 'default' | 'wide'
}

export default function AiSettingInput({
  id,
  label,
  description,
  value,
  onChange,
  onBlur,
  placeholder,
  type = 'text',
  showToggle = false,
  showClear = false,
  onClear,
  loading = false,
  error = null,
  success = null,
  width = 'default',
}: AiSettingInputProps) {
  const { t } = useTranslation()
  const [isVisible, setIsVisible] = useState(false)

  const handleChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      onChange(e.target.value)
    },
    [onChange]
  )

  const handleToggleVisibility = useCallback(() => {
    setIsVisible(prev => !prev)
  }, [])

  const handleClear = useCallback(() => {
    onClear?.()
  }, [onClear])

  const inputType = showToggle && !isVisible ? 'password' : type

  return (
    <Setting controlId={id} label={label} description={description}>
      <div className={`ai-setting-input ai-setting-input--${width}`}>
        <OLFormControl
          id={id}
          type={inputType}
          value={value}
          onChange={handleChange}
          onBlur={onBlur}
          placeholder={placeholder}
          disabled={loading}
          isInvalid={!!error}
          isValid={!!success}
          append={
            <>
              {showToggle && (
                <OLButton
                  variant="ghost"
                  size="sm"
                  onClick={handleToggleVisibility}
                  type="button"
                  className="ai-setting-input__toggle"
                  aria-label={
                    isVisible ? t('ai_api_key_hide') : t('ai_api_key_show')
                  }
                >
                  <MaterialIcon
                    type={isVisible ? 'visibility_off' : 'visibility'}
                  />
                </OLButton>
              )}
              {showClear && value && (
                <OLButton
                  variant="ghost"
                  size="sm"
                  onClick={handleClear}
                  type="button"
                  className="ai-setting-input__clear"
                  aria-label={t('clear')}
                >
                  <MaterialIcon type="close" />
                </OLButton>
              )}
            </>
          }
        />
        {error && (
          <OLFormFeedback type="invalid" className="ai-setting-input__feedback">
            {error}
          </OLFormFeedback>
        )}
        {success && (
          <OLFormFeedback type="valid" className="ai-setting-input__feedback">
            {success}
          </OLFormFeedback>
        )}
      </div>
    </Setting>
  )
}
