import React from 'react'
import { useSchemaLanguage } from '../hooks/use-schema-language'

export const SchemaLanguageSelector: React.FC<{ projectId: string }> = ({ projectId }) => {
  const [language, setLanguage] = useSchemaLanguage(projectId)

  return (
    <select 
      className="schema-panel-language-selector"
      value={language}
      onChange={(e) => setLanguage(e.target.value)}
    >
      <option value="en">English</option>
    </select>
  )
}
