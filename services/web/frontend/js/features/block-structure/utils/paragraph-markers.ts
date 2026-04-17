const CONTENT_START_MARKER =
  /^\s*%\s*@content-start\s+wf:id=(?<id>[A-Za-z0-9_-]+)\s*$/
const CONTENT_END_MARKER = /^\s*%\s*@content-end\s*$/

interface ContentRegion {
  id: string
  from: number
  to: number
}

export const LEGACY_CONTENT_START_MARKER = /^(\s*%\s*@content-start)(\s*)$/

export function createBlockParagraphId() {
  const randomPart =
    typeof globalThis.crypto?.randomUUID === 'function'
      ? globalThis.crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`

  return `wf-${randomPart}`
}

export function parseContentStartMarker(lineText: string) {
  const match = lineText.match(CONTENT_START_MARKER)
  const id = match?.groups?.id
  if (!id) {
    return null
  }

  return { id }
}

export function getLegacyMarkerIdChanges(text: string) {
  const changes: Array<{ from: number; to: number; insert: string }> = []
  let lineStart = 0

  while (lineStart <= text.length) {
    const lineEndIndex = text.indexOf('\n', lineStart)
    const lineEnd = lineEndIndex === -1 ? text.length : lineEndIndex
    const lineText = text.slice(lineStart, lineEnd)
    const legacyMatch = lineText.match(LEGACY_CONTENT_START_MARKER)

    if (legacyMatch) {
      changes.push({
        from: lineStart + legacyMatch[1].length,
        to: lineStart + legacyMatch[1].length,
        insert: ` wf:id=${createBlockParagraphId()}`,
      })
    }

    if (lineEndIndex === -1) {
      break
    }

    lineStart = lineEndIndex + 1
  }

  return changes
}

export function findContentRegions(text: string): ContentRegion[] {
  const regions: ContentRegion[] = []
  let currentRegion: { id: string; from: number } | null = null
  const lineEnds: number[] = []
  let offset = 0

  while (offset < text.length) {
    const nextLineBreak = text.indexOf('\n', offset)
    if (nextLineBreak === -1) {
      lineEnds.push(text.length)
      break
    }
    lineEnds.push(nextLineBreak)
    offset = nextLineBreak + 1
  }

  let lineStart = 0
  for (let i = 0; i < lineEnds.length; i++) {
    const lineEnd = lineEnds[i]
    const lineText = text.slice(lineStart, lineEnd)

    const startMarker = parseContentStartMarker(lineText)
    if (startMarker) {
      if (i + 1 < lineEnds.length) {
        currentRegion = {
          id: startMarker.id,
          from: lineEnds[i] + 1,
        }
      }
    } else if (CONTENT_END_MARKER.test(lineText)) {
      if (currentRegion !== null) {
        const regionEnd = lineStart > 0 ? lineStart - 1 : lineStart
        if (regionEnd >= currentRegion.from) {
          regions.push({ ...currentRegion, to: regionEnd })
        }
        currentRegion = null
      }
    }

    lineStart = lineEnd + 1
  }

  return regions
}

export function isContentStartMarker(lineText: string) {
  return CONTENT_START_MARKER.test(lineText)
}

export function isContentEndMarker(lineText: string) {
  return CONTENT_END_MARKER.test(lineText)
}
