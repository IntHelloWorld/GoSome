import type { SectionInfo } from '../types/extracted-section'
import { createBlockParagraphId } from './paragraph-markers'

const SECTION_MARKER =
  /^\s*%\s*@wf-section-id\s+wf:id=(?<id>[A-Za-z0-9_-]+)\s*$/
const LOOSE_SECTION_MARKER = /^\s*%\s*@wf-section-id\b.*$/
const LEGACY_SECTION_MARKER =
  /^\s*%\s*@wf-section-id\s+(?<id>[A-Za-z0-9_-]+)\s*$/
const MANAGED_SECTION_ID = /^wf-[A-Za-z0-9_-]+$/

interface SectionMarkerLine {
  from: number
  to: number
  text: string
  id: string | null
}

function getLineEnd(text: string, index: number) {
  const lineEnd = text.indexOf('\n', index)
  return lineEnd === -1 ? text.length : lineEnd
}

function formatSectionMarker(id: string) {
  return `% @wf-section-id wf:id=${id}`
}

function isManagedSectionId(id: string) {
  return MANAGED_SECTION_ID.test(id)
}

function createSectionMarkerId() {
  return createBlockParagraphId()
}

function createUniqueSectionId(usedIds: Set<string>, preferredId?: string) {
  if (preferredId && isManagedSectionId(preferredId) && !usedIds.has(preferredId)) {
    usedIds.add(preferredId)
    return preferredId
  }

  while (true) {
    const candidate = createSectionMarkerId()
    if (!usedIds.has(candidate)) {
      usedIds.add(candidate)
      return candidate
    }
  }
}

function scanSectionMarkerLines(text: string) {
  const markerLines: SectionMarkerLine[] = []
  let lineStart = 0

  while (lineStart <= text.length) {
    const lineEnd = getLineEnd(text, lineStart)
    const lineText = text.slice(lineStart, lineEnd)

    if (LOOSE_SECTION_MARKER.test(lineText)) {
      const strictMatch = lineText.match(SECTION_MARKER)
      markerLines.push({
        from: lineStart,
        to: lineEnd,
        text: lineText,
        id: strictMatch?.groups?.id ?? null,
      })
    }

    if (lineEnd === text.length) {
      break
    }

    lineStart = lineEnd + 1
  }

  return markerLines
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

function getMarkerInsertionText(text: string, insertionPoint: number, id: string) {
  const markerLine = `${formatSectionMarker(id)}\n`
  if (
    insertionPoint === text.length &&
    insertionPoint > 0 &&
    text[insertionPoint - 1] !== '\n'
  ) {
    return `\n${markerLine}`
  }
  return markerLine
}

export function parseSectionMarker(lineText: string) {
  const id =
    lineText.match(SECTION_MARKER)?.groups?.id ??
    lineText.match(LEGACY_SECTION_MARKER)?.groups?.id
  if (!id) {
    return null
  }

  return { id }
}

export function getSectionMarkerFixChanges(
  text: string,
  sections: SectionInfo[]
) {
  const changes: Array<{ from: number; to?: number; insert: string }> = []
  const markerLines = scanSectionMarkerLines(text)
  const markersByLineStart = new Map(markerLines.map(marker => [marker.from, marker]))
  const attachedMarkerStarts = new Set<number>()
  const usedIds = new Set<string>()

  for (const section of sections) {
    const insertionPoint = getSectionMarkerInsertionPoint(text, section.to)
    const marker = markersByLineStart.get(insertionPoint)
    const currentId = marker?.id
    const nextId = createUniqueSectionId(usedIds, currentId ?? section.id)

    if (!marker) {
      changes.push({
        from: insertionPoint,
        insert: getMarkerInsertionText(text, insertionPoint, nextId),
      })
      continue
    }

    attachedMarkerStarts.add(marker.from)
    if (currentId !== nextId || marker.text.trim() !== formatSectionMarker(nextId)) {
      changes.push({
        from: marker.from,
        to: marker.to,
        insert: formatSectionMarker(nextId),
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
