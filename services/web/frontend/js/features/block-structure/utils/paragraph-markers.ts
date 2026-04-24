import {
  formatContentStartMarker,
  isContentEndMarker,
  isContentStartMarker,
  parseContentStartMarker,
  scanLines,
} from './composer-marker-lines'

interface ContentRegion {
  id: string
  from: number
  to: number
}

export const LEGACY_CONTENT_START_MARKER = /^(\s*%\s*@content-start)(\s*)$/

interface ContentStartMarkerLine {
  from: number
  to: number
  text: string
  id: string | null
  prefixLength: number | null
}

export function createBlockParagraphId() {
  const randomPart =
    typeof globalThis.crypto?.randomUUID === 'function'
      ? globalThis.crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`

  return `wf-${randomPart}`
}

function scanContentStartMarkerLines(text: string) {
  const markerLines: ContentStartMarkerLine[] = []
  for (const line of scanLines(text)) {
    const lineText = line.text
    const marker = parseContentStartMarker(lineText)
    const legacyMatch = lineText.match(LEGACY_CONTENT_START_MARKER)

    if (marker || legacyMatch) {
      markerLines.push({
        from: line.from,
        to: line.to,
        text: lineText,
        id: marker?.id ?? null,
        prefixLength: legacyMatch ? legacyMatch[1].length : null,
      })
    }
  }

  return markerLines
}

export function getParagraphMarkerIdChanges(text: string) {
  const changes: Array<{ from: number; to: number; insert: string }> = []
  const markerLines = scanContentStartMarkerLines(text)
  const usedIds = new Set<string>()

  for (const marker of markerLines) {
    if (marker.prefixLength !== null) {
      changes.push({
        from: marker.from + marker.prefixLength,
        to: marker.from + marker.prefixLength,
        insert: ` wf:id=${createBlockParagraphId()}`,
      })
      continue
    }

    if (!marker.id) {
      continue
    }

    if (usedIds.has(marker.id)) {
      changes.push({
        from: marker.from,
        to: marker.to,
        insert: formatContentStartMarker(createBlockParagraphId()),
      })
      continue
    }

    usedIds.add(marker.id)
  }

  return changes
}

export const getLegacyMarkerIdChanges = getParagraphMarkerIdChanges

export function findContentRegions(text: string): ContentRegion[] {
  const regions: ContentRegion[] = []
  let currentRegion: { id: string; from: number } | null = null
  const lines = scanLines(text)
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const lineText = line.text
    const startMarker = parseContentStartMarker(lineText)
    if (startMarker) {
      if (i + 1 < lines.length) {
        currentRegion = {
          id: startMarker.id,
          from: line.to + 1,
        }
      }
    } else if (isContentEndMarker(lineText)) {
      if (currentRegion !== null) {
        const regionEnd = line.from > 0 ? line.from - 1 : line.from
        if (regionEnd >= currentRegion.from) {
          regions.push({ ...currentRegion, to: regionEnd })
        }
        currentRegion = null
      }
    }
  }

  return regions
}
export { isContentEndMarker, isContentStartMarker, parseContentStartMarker }
