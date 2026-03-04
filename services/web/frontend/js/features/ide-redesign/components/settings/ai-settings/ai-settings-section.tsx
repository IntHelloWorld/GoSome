import React from 'react'
import { useTranslation } from 'react-i18next'
import { useAiConfig } from '@/features/schema-panel/hooks/use-ai-config'
import MaterialIcon from '@/shared/components/material-icon'
import AiApiKeySetting from './ai-api-key-setting'
import AiModelSetting from './ai-model-setting'
import AiBaseUrlSetting from './ai-base-url-setting'
import AiTestModelSetting from './ai-test-model-setting'

export default function AiSettingsSection() {
  const { t } = useTranslation()
  const { enabled } = useAiConfig()

  if (!enabled) {
    return (
      <div className="ai-settings-section ai-settings-section--disabled">
        <div className="ai-settings-section__notice">
          <MaterialIcon type="info" />
          <p>{t('ai_features_disabled')}</p>
        </div>
      </div>
    )
  }

  return (
    <div className="ai-settings-section">
      <div className="ide-settings-section ide-settings-section--ai">
        <AiApiKeySetting />
        <AiModelSetting />
        <AiBaseUrlSetting />
        <AiTestModelSetting />
      </div>
    </div>
  )
}
