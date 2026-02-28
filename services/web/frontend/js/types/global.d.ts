// Global type declarations for Overleaf settings

interface AiSettings {
  enabled?: boolean
  model?: string
  baseUrl?: string
  apiKey?: string
}

interface OlSettings {
  ai?: AiSettings
  [key: string]: unknown
}

declare global {
  interface Window {
    olSettings?: OlSettings
  }
}

export {}
