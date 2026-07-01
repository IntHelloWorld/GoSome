import {
  getLineEnd,
  isSectionMarkerLine,
  scanLines,
} from '../markers/composer-marker-lines'
import {
  getLineDeletionRange,
  type SourceTextChange,
} from '../source/source-text-changes'

function findMatchingBrace(text: string, openIndex: number) {
  let depth = 0

  for (let index = openIndex; index < text.length; index++) {
    const char = text[index]
    if (char === '\\') {
      index += 1
      continue
    }

    if (char === '{') {
      depth += 1
      continue
    }

    if (char === '}') {
      depth -= 1
      if (depth === 0) {
        return index
      }
    }
  }

  return -1
}

export function hasIncompleteSectionCommand(text: string) {
  const sectionCommandPattern =
    /\\(?:part|chapter|section|subsection|subsubsection|paragraph|subparagraph)\s*\*?/g
  let match: RegExpExecArray | null

  while ((match = sectionCommandPattern.exec(text))) {
    let index = match.index + match[0].length
    while (index < text.length && /\s/.test(text[index])) {
      index += 1
    }

    if (text[index] === '[') {
      const optionalEnd = text.indexOf(']', index + 1)
      if (optionalEnd === -1) {
        return true
      }
      index = optionalEnd + 1
      while (index < text.length && /\s/.test(text[index])) {
        index += 1
      }
    }

    if (text[index] !== '{' || findMatchingBrace(text, index) === -1) {
      return true
    }
  }

  return false
}

export function getIncompleteSectionMarkerDeletionChanges(text: string) {
  const changes: SourceTextChange[] = []
  const markerLinesByStart = new Map(
    scanLines(text)
      .filter(line => isSectionMarkerLine(line.text))
      .map(line => [line.from, line] as const)
  )
  const deletedMarkerStarts = new Set<number>()
  const sectionCommandPattern =
    /\\(?:part|chapter|section|subsection|subsubsection|paragraph|subparagraph)\s*\*?/g
  let match: RegExpExecArray | null

  while ((match = sectionCommandPattern.exec(text))) {
    let index = match.index + match[0].length
    while (index < text.length && /\s/.test(text[index])) {
      index += 1
    }

    if (text[index] === '[') {
      const optionalEnd = text.indexOf(']', index + 1)
      if (optionalEnd === -1) {
        index = getLineEnd(text, index)
      } else {
        index = optionalEnd + 1
        while (index < text.length && /\s/.test(text[index])) {
          index += 1
        }
      }
    }

    if (text[index] !== '{') {
      continue
    }

    if (findMatchingBrace(text, index) !== -1) {
      continue
    }

    const lineEnd = getLineEnd(text, index)
    const markerStart = lineEnd < text.length ? lineEnd + 1 : lineEnd
    const marker = markerLinesByStart.get(markerStart)
    if (!marker || deletedMarkerStarts.has(marker.from)) {
      continue
    }

    deletedMarkerStarts.add(marker.from)
    changes.push({
      ...getLineDeletionRange(text, marker),
      insert: '',
    })
  }

  return changes
}
