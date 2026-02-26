import { useState, useEffect } from 'react'

export function useSchemaLanguage(projectId: string): [string, (language: string) => void] {
  const [language, setLanguage] = useState<string>('en')

  useEffect(() => {
    const storageKey = `schema-panel-language-${projectId}`
    const savedLanguage = localStorage.getItem(storageKey)
    if (savedLanguage) {
      setLanguage(savedLanguage)
    }
  }, [projectId])

  const handleSetLanguage = (newLanguage: string) => {
    setLanguage(newLanguage)
    const storageKey = `schema-panel-language-${projectId}`
    localStorage.setItem(storageKey, newLanguage)
  }

  return [language, handleSetLanguage]
}
