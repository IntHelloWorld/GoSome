import path from 'path-browserify'
import { createBlockParagraphId } from './paragraph-markers'
import {
  formatIncludeMarker,
  getLineEnd,
  isIncludeMarkerLine,
  parseIncludeMarker,
  scanLines,
} from './composer-marker-lines'

const MANAGED_INCLUDE_ID = /^wf-[A-Za-z0-9_-]+$/
const INPUT_REGEX =
  /\\(?:input|include)(?![A-Za-z@])\s*(?:\{([^}\n]+)\}|([^\s%]+))/g

export interface IncludedFileMarkerMatch {
  docId: string
  path: string
  markerId: string
  from: number
  to: number
}

interface IncludeMarkerLine {
  from: number
  to: number
  text: string
  id: string | null
}

interface IncludeCommandLine {
  from: number
  to: number
  resolvedPath: string | null
  marker: IncludeMarkerLine | null
}

function stripLatexComment(line: string) {
  for (let index = 0; index < line.length; index++) {
    if (line[index] !== '%') {
      continue
    }

    let backslashCount = 0
    for (let cursor = index - 1; cursor >= 0 && line[cursor] === '\\'; cursor--) {
      backslashCount += 1
    }

    if (backslashCount % 2 === 0) {
      return line.slice(0, index)
    }
  }

  return line
}

function getPathVariants(rawPath: string) {
  const normalized = path.posix.normalize(rawPath)
  return [
    normalized,
    normalized.startsWith('/') ? normalized.slice(1) : normalized,
    normalized.startsWith('/') ? normalized : `/${normalized}`,
  ]
}

function resolveIncludedPath(
  hostPath: string,
  filePath: string,
  knownPaths: Set<string>
) {
  const basePath = path.posix.normalize(
    path.posix.join(path.posix.dirname(hostPath), filePath)
  )
  const candidates = [basePath]

  if (!basePath.toLowerCase().endsWith('.tex')) {
    candidates.push(`${basePath}.tex`)
  }

  for (const candidate of candidates) {
    for (const variant of getPathVariants(candidate)) {
      if (knownPaths.has(variant)) {
        return variant
      }
    }
  }

  return null
}

function isManagedIncludeId(id: string) {
  return MANAGED_INCLUDE_ID.test(id)
}

function createIncludeMarkerId() {
  return createBlockParagraphId()
}

function createFallbackIncludeId(docId: string) {
  return `wf-include-${docId}`
}

function createUniqueIncludeId(usedIds: Set<string>, preferredId?: string | null) {
  if (preferredId && isManagedIncludeId(preferredId) && !usedIds.has(preferredId)) {
    usedIds.add(preferredId)
    return preferredId
  }

  while (true) {
    const candidate = createIncludeMarkerId()
    if (!usedIds.has(candidate)) {
      usedIds.add(candidate)
      return candidate
    }
  }
}

function scanIncludeMarkerLines(text: string) {
  const markerLines: IncludeMarkerLine[] = []
  for (const line of scanLines(text)) {
    if (isIncludeMarkerLine(line.text)) {
      markerLines.push({
        from: line.from,
        to: line.to,
        text: line.text,
        id: parseIncludeMarker(line.text)?.id ?? null,
      })
    }
  }

  return markerLines
}

function getMarkerDeletionRange(text: string, marker: IncludeMarkerLine) {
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
  const markerLine = `${formatIncludeMarker(id)}\n`
  if (
    insertionPoint === text.length &&
    insertionPoint > 0 &&
    text[insertionPoint - 1] !== '\n'
  ) {
    return `\n${markerLine}`
  }
  return markerLine
}

function scanIncludeCommands(
  text: string,
  hostPath: string,
  includedDocs: Array<{ docId: string; path: string }>
) {
  const knownPaths = new Set(
    includedDocs.flatMap(doc => getPathVariants(doc.path))
  )
  const markersByLineStart = new Map(
    scanIncludeMarkerLines(text).map(marker => [marker.from, marker])
  )
  const commandLines: IncludeCommandLine[] = []
  let lineStart = 0

  while (lineStart <= text.length) {
    const lineEnd = getLineEnd(text, lineStart)
    const lineText = text.slice(lineStart, lineEnd)
    const searchableLine = stripLatexComment(lineText)
    INPUT_REGEX.lastIndex = 0

    let resolvedPath: string | null = null
    let match: RegExpExecArray | null

    while ((match = INPUT_REGEX.exec(searchableLine)) !== null) {
      const filePath = (match[1] ?? match[2] ?? '').trim()
      if (!filePath) {
        continue
      }

      resolvedPath = resolveIncludedPath(hostPath, filePath, knownPaths)
      if (resolvedPath) {
        break
      }
    }

    if (resolvedPath) {
      const markerLineStart =
        lineEnd < text.length ? lineEnd + 1 : text.length + 1
      commandLines.push({
        from: lineStart,
        to: lineEnd,
        resolvedPath,
        marker: markersByLineStart.get(markerLineStart) ?? null,
      })
    }

    if (lineEnd === text.length) {
      break
    }

    lineStart = lineEnd + 1
  }

  return commandLines
}

export function extractIncludedFileMarkers(
  text: string,
  hostPath: string,
  includedDocs: Array<{
    docId: string
    path: string
    includeMarkerId?: string | null
  }>
): IncludedFileMarkerMatch[] {
  const commandLines = scanIncludeCommands(text, hostPath, includedDocs)
  const docsByPath = new Map(
    includedDocs.flatMap(doc =>
      getPathVariants(doc.path).map(variant => [variant, doc] as const)
    )
  )
  const matchedDocIds = new Set<string>()
  const matches: IncludedFileMarkerMatch[] = []

  for (const commandLine of commandLines) {
    const matchedDoc = commandLine.resolvedPath
      ? docsByPath.get(commandLine.resolvedPath)
      : null
    const markerId =
      commandLine.marker?.id ??
      matchedDoc?.includeMarkerId ??
      (matchedDoc ? createFallbackIncludeId(matchedDoc.docId) : null)

    if (!matchedDoc || !markerId || matchedDocIds.has(matchedDoc.docId)) {
      continue
    }

    matchedDocIds.add(matchedDoc.docId)
    matches.push({
      docId: matchedDoc.docId,
      path: matchedDoc.path,
      markerId,
      from: commandLine.from,
      to: commandLine.to,
    })
  }

  return matches
}

export function findIncludedFileMarkerById(text: string, markerId: string) {
  const markerLines = scanIncludeMarkerLines(text)
  const markersByLineStart = new Map(markerLines.map(marker => [marker.from, marker]))
  let lineStart = 0

  while (lineStart <= text.length) {
    const lineEnd = getLineEnd(text, lineStart)
    const nextLineStart = lineEnd < text.length ? lineEnd + 1 : text.length + 1
    const marker = markersByLineStart.get(nextLineStart)

    if (marker?.id === markerId) {
      let rangeTo = marker.to
      if (text[rangeTo] === '\n') {
        rangeTo += 1
      } else if (lineEnd < text.length) {
        rangeTo = lineEnd + 1
      }

      return {
        id: markerId,
        from: lineStart,
        to: rangeTo,
      }
    }

    if (lineEnd === text.length) {
      break
    }

    lineStart = lineEnd + 1
  }

  return null
}

export function getIncludeMarkerFixChanges(
  text: string,
  hostPath: string,
  includedDocs: Array<{
    docId: string
    path: string
    includeMarkerId?: string | null
  }>
) {
  const changes: Array<{ from: number; to?: number; insert: string }> = []
  const commandLines = scanIncludeCommands(text, hostPath, includedDocs)
  const attachedMarkerStarts = new Set<number>()
  const usedIds = new Set<string>()
  const docsByPath = new Map(
    includedDocs.flatMap(doc =>
      getPathVariants(doc.path).map(variant => [variant, doc] as const)
    )
  )
  const matchedDocIds = new Set<string>()

  for (const commandLine of commandLines) {
    const matchedDoc = commandLine.resolvedPath
      ? docsByPath.get(commandLine.resolvedPath)
      : null

    if (!matchedDoc || matchedDocIds.has(matchedDoc.docId)) {
      continue
    }

    matchedDocIds.add(matchedDoc.docId)
    const currentId = commandLine.marker?.id
    const nextId = createUniqueIncludeId(
      usedIds,
      currentId ??
        matchedDoc.includeMarkerId ??
        createFallbackIncludeId(matchedDoc.docId)
    )
    const insertionPoint = commandLine.to === text.length ? text.length : commandLine.to + 1

    if (!commandLine.marker) {
      changes.push({
        from: insertionPoint,
        insert: getMarkerInsertionText(text, insertionPoint, nextId),
      })
      continue
    }

    attachedMarkerStarts.add(commandLine.marker.from)
    if (
      currentId !== nextId ||
      commandLine.marker.text.trim() !== formatIncludeMarker(nextId)
    ) {
      changes.push({
        from: commandLine.marker.from,
        to: commandLine.marker.to,
        insert: formatIncludeMarker(nextId),
      })
    }
  }

  for (const marker of scanIncludeMarkerLines(text)) {
    if (attachedMarkerStarts.has(marker.from)) {
      continue
    }

    const { from, to } = getMarkerDeletionRange(text, marker)
    changes.push({ from, to, insert: '' })
  }

  changes.sort((left, right) => right.from - left.from)
  return changes
}

export { parseIncludeMarker }
