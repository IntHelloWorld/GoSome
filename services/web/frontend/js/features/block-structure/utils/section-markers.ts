import type { SectionInfo } from '../types/extracted-section'
import {
  formatSectionMarker,
  getLineEnd,
  isSectionMarkerLine,
  parseSectionMarker,
  scanLines,
  type SectionMarkerKind,
} from './composer-marker-lines'
import { createComposerShortIdAllocator } from './composer-block-id-pool'

interface SectionMarkerLine {
  from: number
  to: number
  text: string
  id: string | null
  kind: SectionMarkerKind | null
}

function getSectionMarkerKind(level: number): SectionMarkerKind {
  if (level <= 3) {
    return 'sec'
  }

  if (level === 4) {
    return 'subsec'
  }

  return 'subsubsec'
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

function getSectionMarkerInsertionPoint(text: string, sectionTo: number) {
  const sectionLineEnd = getLineEnd(text, sectionTo)
  return sectionLineEnd === text.length ? text.length : sectionLineEnd + 1
}

function getMarkerDeletionRange(text: string, marker: SectionMarkerLine) {
  let from = marker.from
  let to = marker.to

  if (text[to] === '\n') {
    to += 1
  } else if (from > 0 && text[from - 1] === '\n') {
    from -= 1
  }

  return { from, to }
}

function getMarkerInsertionText(
  text: string,
  insertionPoint: number,
  id: string,
  kind: SectionMarkerKind
) {
  const markerLine = `${formatSectionMarker(id, kind)}\n`
  if (
    insertionPoint === text.length &&
    insertionPoint > 0 &&
    text[insertionPoint - 1] !== '\n'
  ) {
    return `\n${markerLine}`
  }
  return markerLine
}

export function getSectionMarkerFixChanges(
  text: string,
  sections: SectionInfo[],
  reservedIds: Iterable<string> = []
) {
  const changes: Array<{ from: number; to?: number; insert: string }> = []
  const markerLines = scanSectionMarkerLines(text)
  const markersByLineStart = new Map(markerLines.map(marker => [marker.from, marker]))
  const attachedMarkerStarts = new Set<number>()
  const allocator = createComposerShortIdAllocator(reservedIds)

  for (const section of sections) {
    const insertionPoint = getSectionMarkerInsertionPoint(text, section.to)
    const marker = markersByLineStart.get(insertionPoint)
    const currentId = marker?.id
    const kind = getSectionMarkerKind(section.level)
    const nextId = allocator.claimOrAllocate(currentId ?? section.id, kind)

    if (!marker) {
      changes.push({
        from: insertionPoint,
        insert: getMarkerInsertionText(text, insertionPoint, nextId, kind),
      })
      continue
    }

    attachedMarkerStarts.add(marker.from)
    if (
      currentId !== nextId ||
      marker.kind !== kind ||
      marker.text.trim() !== formatSectionMarker(nextId, kind)
    ) {
      changes.push({
        from: marker.from,
        to: marker.to,
        insert: formatSectionMarker(nextId, kind),
      })
    }
  }

  for (const marker of markerLines) {
    if (attachedMarkerStarts.has(marker.from)) {
      continue
    }

    const { from, to } = getMarkerDeletionRange(text, marker)
    changes.push({ from, to, insert: '' })
  }

  changes.sort((left, right) => right.from - left.from)
  return changes
}

export { parseSectionMarker }
