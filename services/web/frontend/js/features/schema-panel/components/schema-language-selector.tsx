import React from 'react'
import { useSchemaLanguage } from '../hooks/use-schema-language'
import { useTranslation } from 'react-i18next'

export const SchemaLanguageSelector: React.FC<{ projectId: string }> = ({ projectId }) => {
  const [language, setLanguage] = useSchemaLanguage(projectId)
  const { t } = useTranslation()

  return (
    <select 
      className="schema-panel-language-selector"
      value={language}
      onChange={(e) => setLanguage(e.target.value)}
    >
      <option value="en">{t('en')}</option>
    </select>
  )
}
