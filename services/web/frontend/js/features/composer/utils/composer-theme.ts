import type { CSSProperties } from 'react'
import getMeta from '@/utils/meta'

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

const defaultComposerTheme: ComposerTheme = {
  backgroundColor: '#FFFFFF',
  color: '#000000',
  secondaryColor: '#000000',
  surfaceBackgroundColor: '#FFFFFF',
  hoverBackgroundColor: '#FFFFFF',
  borderColor: '#FFFFFF',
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

export function resolveComposerEditorTheme(editorTheme: string) {
  const themes = getMeta('ol-editorThemes') || []
  const legacyThemes = getMeta('ol-legacyEditorThemes') || []
  const themeExists =
    themes.some(theme => theme.name === editorTheme) ||
    legacyThemes.some(theme => theme.name === editorTheme)

  return themeExists && editorTheme ? editorTheme : 'textmate'
}

export async function loadComposerTheme(
  editorTheme: string
): Promise<ComposerTheme> {
  const resolvedTheme = resolveComposerEditorTheme(editorTheme)

  try {
    const themeModule = (await import(
      /* webpackChunkName: "cm6-theme" */ `../../source-editor/themes/cm6/${resolvedTheme}.json`
    )) as CmThemeJson
    const rootRule = themeModule.theme?.['&']
    const guttersRule = themeModule.theme?.['.cm-gutters']
    const activeLineRule = themeModule.theme?.['.cm-activeLine']
    const activeLineGutterRule = themeModule.theme?.['.cm-activeLineGutter']

    const backgroundColor =
      getThemeValue(rootRule, 'backgroundColor', 'background') ??
      defaultComposerTheme.backgroundColor
    const color =
      getThemeValue(rootRule, 'color') ?? defaultComposerTheme.color
    const secondaryColor =
      getThemeValue(guttersRule, 'color') ?? color
    const surfaceBackgroundColor =
      getThemeValue(guttersRule, 'background', 'backgroundColor') ??
      backgroundColor
    const hoverBackgroundColor =
      getThemeValue(activeLineRule, 'background', 'backgroundColor') ??
      surfaceBackgroundColor
    const borderColor =
      getThemeValue(activeLineGutterRule, 'backgroundColor', 'background') ??
      hoverBackgroundColor

    return {
      backgroundColor,
      color,
      secondaryColor,
      surfaceBackgroundColor,
      hoverBackgroundColor,
      borderColor,
    }
  } catch {
    return defaultComposerTheme
  }
}

export function composerThemeToCssVars(
  theme: ComposerTheme
): CSSProperties {
  return {
    '--composer-editor-bg-color': theme.backgroundColor,
    '--composer-editor-color': theme.color,
    '--composer-editor-color-secondary': theme.secondaryColor,
    '--composer-editor-surface-bg-color': theme.surfaceBackgroundColor,
    '--composer-editor-hover-bg-color': theme.hoverBackgroundColor,
    '--composer-editor-border-color': theme.borderColor,
  } as CSSProperties
}
