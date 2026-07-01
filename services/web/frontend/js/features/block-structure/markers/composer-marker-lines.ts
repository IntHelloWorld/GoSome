export const COMPOSER_MARKER_ID = '[A-Za-z][A-Za-z0-9]*'

const BLOCK_ID_PART = `(?<id>${COMPOSER_MARKER_ID})`
const CONTENT_START_MARKER = new RegExp(
  `^\\s*%\\s*para_start@blockid:${BLOCK_ID_PART}\\s*$`
)
const CONTENT_END_MARKER = new RegExp(
  `^\\s*%\\s*para_end@blockid:${BLOCK_ID_PART}\\s*$`
)
const FIGURE_START_MARKER = new RegExp(
  `^\\s*%\\s*fig_start@blockid:${BLOCK_ID_PART}\\s*$`
)
const FIGURE_END_MARKER = new RegExp(
  `^\\s*%\\s*fig_end@blockid:${BLOCK_ID_PART}\\s*$`
)
const TABLE_START_MARKER = new RegExp(
  `^\\s*%\\s*tbl_start@blockid:${BLOCK_ID_PART}\\s*$`
)
const TABLE_END_MARKER = new RegExp(
  `^\\s*%\\s*tbl_end@blockid:${BLOCK_ID_PART}\\s*$`
)
const SECTION_MARKER = new RegExp(
  `^\\s*%\\s*(?<kind>sec|subsec|subsubsec)@blockid:${BLOCK_ID_PART}\\s*$`
)
const INCLUDE_MARKER = new RegExp(
  `^\\s*%\\s*file@blockid:${BLOCK_ID_PART}\\s*$`
)

const LOOSE_SECTION_MARKER = /^\s*%\s*(?:sec|subsec|subsubsec)@blockid:\S+\s*$/
const LOOSE_INCLUDE_MARKER = /^\s*%\s*file@blockid:\S+\s*$/

export interface ComposerMarkerLine {
  from: number
  to: number
  text: string
}

export interface ComposerMarkerLineWithId extends ComposerMarkerLine {
  id: string | null
}

export function getLineEnd(text: string, index: number) {
  const lineEnd = text.indexOf('\n', index)
  return lineEnd === -1 ? text.length : lineEnd
}

export function scanLines(text: string) {
  const lines: ComposerMarkerLine[] = []
  let lineStart = 0

  while (lineStart <= text.length) {
    const lineEnd = getLineEnd(text, lineStart)
    lines.push({
      from: lineStart,
      to: lineEnd,
      text: text.slice(lineStart, lineEnd),
    })

    if (lineEnd === text.length) {
      break
    }

    lineStart = lineEnd + 1
  }

  return lines
}

export function parseContentStartMarker(lineText: string) {
  const id = lineText.match(CONTENT_START_MARKER)?.groups?.id
  return id ? { id } : null
}

export function parseContentEndMarker(lineText: string) {
  const id = lineText.match(CONTENT_END_MARKER)?.groups?.id
  return id ? { id } : null
}

export function isContentStartMarker(lineText: string) {
  return CONTENT_START_MARKER.test(lineText)
}

export function isContentEndMarker(lineText: string) {
  return CONTENT_END_MARKER.test(lineText)
}

export function parseSectionMarker(lineText: string) {
  const match = lineText.match(SECTION_MARKER)
  const id = match?.groups?.id
  const kind = match?.groups?.kind
  return id && kind ? { id, kind: kind as SectionMarkerKind } : null
}

export function parseBlockEnvironmentStartMarker(lineText: string) {
  const figureId = lineText.match(FIGURE_START_MARKER)?.groups?.id
  if (figureId) return { id: figureId, type: 'figure' as const }

  const tableId = lineText.match(TABLE_START_MARKER)?.groups?.id
  if (tableId) return { id: tableId, type: 'table' as const }

  return null
}

export function parseBlockEnvironmentEndMarker(lineText: string) {
  const figureId = lineText.match(FIGURE_END_MARKER)?.groups?.id
  if (figureId) return { id: figureId, type: 'figure' as const }

  const tableId = lineText.match(TABLE_END_MARKER)?.groups?.id
  if (tableId) return { id: tableId, type: 'table' as const }

  return null
}

export function isBlockEnvironmentStartMarker(lineText: string) {
  return FIGURE_START_MARKER.test(lineText) || TABLE_START_MARKER.test(lineText)
}

export function isBlockEnvironmentEndMarker(lineText: string) {
  return FIGURE_END_MARKER.test(lineText) || TABLE_END_MARKER.test(lineText)
}

export function parseStrictSectionMarker(lineText: string) {
  const id = lineText.match(SECTION_MARKER)?.groups?.id
  return id ? { id } : null
}

export function isSectionMarkerLine(lineText: string) {
  return LOOSE_SECTION_MARKER.test(lineText)
}

export function parseIncludeMarker(lineText: string) {
  const id = lineText.match(INCLUDE_MARKER)?.groups?.id
  return id ? { id } : null
}

export function isIncludeMarkerLine(lineText: string) {
  return LOOSE_INCLUDE_MARKER.test(lineText)
}

export function formatContentStartMarker(id: string) {
  return `% para_start@blockid:${id}`
}

export function formatContentEndMarker(id: string) {
  return `% para_end@blockid:${id}`
}

export type SectionMarkerKind = 'sec' | 'subsec' | 'subsubsec'

export function formatSectionMarker(
  id: string,
  kind: SectionMarkerKind = 'sec'
) {
  return `% ${kind}@blockid:${id}`
}

export function formatIncludeMarker(id: string) {
  return `% file@blockid:${id}`
}

export function formatBlockEnvironmentStartMarker(
  id: string,
  type: 'figure' | 'table'
) {
  return `% ${type === 'figure' ? 'fig' : 'tbl'}_start@blockid:${id}`
}

export function formatBlockEnvironmentEndMarker(
  id: string,
  type: 'figure' | 'table'
) {
  return `% ${type === 'figure' ? 'fig' : 'tbl'}_end@blockid:${id}`
}
