import type { CSSProperties } from 'react'
import type { ActiveOverallTheme } from '@/shared/hooks/use-active-overall-theme'
import lightTheme from '../../source-editor/themes/cm6/light.json'
import darkTheme from '../../source-editor/themes/cm6/dark.json'

type ThemeStyleRule = Record<string, string | number>

type CmThemeJson = {
  theme?: Record<string, ThemeStyleRule>
}

export type ComposerTheme = {
  backgroundColor: string
  color: string
  secondaryColor: string
  surfaceBackgroundColor: string
  hoverBackgroundColor: string
  borderColor: string
}

function getThemeValue(
  rule: ThemeStyleRule | undefined,
  ...keys: string[]
): string | undefined {
  for (const key of keys) {
    const value = rule?.[key]
    if (typeof value === 'string' && value.trim()) {
      return value
    }
  }

  return undefined
}

function getRequiredThemeValue(
  rule: ThemeStyleRule | undefined,
  selector: string,
  ...keys: string[]
): string {
  const value = getThemeValue(rule, ...keys)
  if (!value) {
    throw new Error(
      `Editor theme selector ${selector} must define one of: ${keys.join(', ')}`
    )
  }
  return value
}

export function getComposerTheme(
  activeTheme: ActiveOverallTheme
): ComposerTheme {
  const themeModule: CmThemeJson =
    activeTheme === 'dark' ? darkTheme : lightTheme
  const rootRule = themeModule.theme?.['&']
  const guttersRule = themeModule.theme?.['.cm-gutters']
  const activeLineRule = themeModule.theme?.['.cm-activeLine']
  const activeLineGutterRule = themeModule.theme?.['.cm-activeLineGutter']

  const backgroundColor = getRequiredThemeValue(
    rootRule,
    '&',
    'backgroundColor',
    'background'
  )
  const color = getRequiredThemeValue(rootRule, '&', 'color')
  const secondaryColor = getRequiredThemeValue(
    guttersRule,
    '.cm-gutters',
    'color'
  )
  const surfaceBackgroundColor = getRequiredThemeValue(
    guttersRule,
    '.cm-gutters',
    'background',
    'backgroundColor'
  )
  const hoverBackgroundColor = getRequiredThemeValue(
    activeLineRule,
    '.cm-activeLine',
    'background',
    'backgroundColor'
  )
  const borderColor = getRequiredThemeValue(
    activeLineGutterRule,
    '.cm-activeLineGutter',
    'backgroundColor',
    'background'
  )

  return {
    backgroundColor,
    color,
    secondaryColor,
    surfaceBackgroundColor,
    hoverBackgroundColor,
    borderColor,
  }
}

export function composerThemeToCssVars(theme: ComposerTheme): CSSProperties {
  return {
    '--composer-editor-bg-color': theme.backgroundColor,
    '--composer-editor-color': theme.color,
    '--composer-editor-color-secondary': theme.secondaryColor,
    '--composer-editor-surface-bg-color': theme.surfaceBackgroundColor,
    '--composer-editor-hover-bg-color': theme.hoverBackgroundColor,
    '--composer-editor-border-color': theme.borderColor,
  } as CSSProperties
}
