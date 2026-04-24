export const COMPOSER_MARKER_ID = '[A-Za-z0-9_-]+'

const CONTENT_START_MARKER = new RegExp(
  `^\\s*%\\s*@content-start\\s+wf:id=(?<id>${COMPOSER_MARKER_ID})\\s*$`
)
const CONTENT_END_MARKER = /^\s*%\s*@content-end\s*$/
const SECTION_MARKER = new RegExp(
  `^\\s*%\\s*@wf-section-id\\s+wf:id=(?<id>${COMPOSER_MARKER_ID})\\s*$`
)
const LEGACY_SECTION_MARKER = new RegExp(
  `^\\s*%\\s*@wf-section-id\\s+(?<id>${COMPOSER_MARKER_ID})\\s*$`
)
const INCLUDE_MARKER = new RegExp(
  `^\\s*%\\s*@wf-include-id\\s+wf:id=(?<id>${COMPOSER_MARKER_ID})\\s*$`
)

const LOOSE_SECTION_MARKER = /^\s*%\s*@wf-section-id\b.*$/
const LOOSE_INCLUDE_MARKER = /^\s*%\s*@wf-include-id\b.*$/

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

export function isContentStartMarker(lineText: string) {
  return CONTENT_START_MARKER.test(lineText)
}

export function isContentEndMarker(lineText: string) {
  return CONTENT_END_MARKER.test(lineText)
}

export function parseSectionMarker(lineText: string) {
  const id =
    lineText.match(SECTION_MARKER)?.groups?.id ??
    lineText.match(LEGACY_SECTION_MARKER)?.groups?.id
  return id ? { id } : null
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
  return `% @content-start wf:id=${id}`
}

export function formatContentEndMarker() {
  return '% @content-end'
}

export function formatSectionMarker(id: string) {
  return `% @wf-section-id wf:id=${id}`
}

export function formatIncludeMarker(id: string) {
  return `% @wf-include-id wf:id=${id}`
}
