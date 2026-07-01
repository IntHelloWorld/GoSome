import {
  isSectionMarkerLine,
  parseSectionMarker,
  scanLines,
  type SectionMarkerKind,
} from './composer-marker-lines'

interface SectionMarkerLine {
  from: number
  to: number
  text: string
  id: string | null
  kind: SectionMarkerKind | null
}

function scanSectionMarkerLines(text: string) {
  const markerLines: SectionMarkerLine[] = []
  for (const line of scanLines(text)) {
    if (isSectionMarkerLine(line.text)) {
      const marker = parseSectionMarker(line.text)
      markerLines.push({
        from: line.from,
        to: line.to,
        text: line.text,
        id: marker?.id ?? null,
        kind: marker?.kind ?? null,
      })
    }
  }

  return markerLines
}

export function findSectionMarkerById(text: string, markerId: string) {
  const marker = scanSectionMarkerLines(text).find(line => line.id === markerId)
  if (!marker) {
    return null
  }

  let to = marker.to
  if (text[to] === '\n') {
    to += 1
  }

  return {
    id: markerId,
    from: marker.from,
    to,
  }
}

export { parseSectionMarker }
