import type { Tree } from '@lezer/common'
import {
  getPathVariants,
  scanIncludeCommands,
  scanIncludeMarkerLines,
  type IncludeExtractorCandidate,
} from '../latex/include-commands'
import {
  getLineEnd,
  parseIncludeMarker,
} from './composer-marker-lines'

export interface IncludedFileMarkerMatch {
  docId: string
  path: string
  markerId: string
  from: number
  to: number
}

export interface IncludedFileReference {
  docId: string
  path: string
  from: number
  to: number
  commandFrom: number
  commandTo: number
}

export function extractIncludedFileMarkers(
  text: string,
  hostPath: string,
  includedDocs: IncludeExtractorCandidate[],
  tree?: Tree
): IncludedFileMarkerMatch[] {
  const commandLines = scanIncludeCommands(text, hostPath, includedDocs, tree)
  const docsByPath = new Map(
    includedDocs.flatMap(doc =>
      getPathVariants(doc.path).map(variant => [variant, doc] as const)
    )
  )
  const matches: IncludedFileMarkerMatch[] = []

  for (const commandLine of commandLines) {
    const matchedDoc = commandLine.resolvedPath
      ? docsByPath.get(commandLine.resolvedPath)
      : null
    const markerId = commandLine.marker?.id ?? null

    if (!matchedDoc || !markerId) {
      continue
    }

    matches.push({
      docId: matchedDoc.docId,
      path: matchedDoc.path,
      markerId,
      from: commandLine.from,
      to: commandLine.marker?.to ?? commandLine.to,
    })
  }

  return matches
}

export function extractIncludedFileReferences(
  text: string,
  hostPath: string,
  includedDocs: Array<Pick<IncludeExtractorCandidate, 'docId' | 'path'>>,
  tree?: Tree
): IncludedFileReference[] {
  const commandLines = scanIncludeCommands(text, hostPath, includedDocs, tree)
  const docsByPath = new Map(
    includedDocs.flatMap(doc =>
      getPathVariants(doc.path).map(variant => [variant, doc] as const)
    )
  )
  const references: IncludedFileReference[] = []

  for (const commandLine of commandLines) {
    const matchedDoc = commandLine.resolvedPath
      ? docsByPath.get(commandLine.resolvedPath)
      : null
    if (!matchedDoc) {
      continue
    }

    references.push({
      docId: matchedDoc.docId,
      path: matchedDoc.path,
      from: commandLine.from,
      to: commandLine.to,
      commandFrom: commandLine.commandFrom,
      commandTo: commandLine.commandTo,
    })
  }

  return references
}

export function findIncludedFileMarkerById(text: string, markerId: string) {
  const markerLines = scanIncludeMarkerLines(text)
  const markersByLineStart = new Map(
    markerLines.map(marker => [marker.from, marker])
  )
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

export { parseIncludeMarker, type IncludeExtractorCandidate }
