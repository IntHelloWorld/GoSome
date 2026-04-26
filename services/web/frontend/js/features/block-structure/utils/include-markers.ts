import path from 'path-browserify'
import type { SyntaxNode, Tree } from '@lezer/common'
import type { LatexStructureExtractor } from './latex-structure-extraction'
import { createBlockParagraphId } from './paragraph-markers'
import { parseLatex } from './latex-structure-extraction'
import {
  formatIncludeMarker,
  getLineEnd,
  isIncludeMarkerLine,
  parseIncludeMarker,
  scanLines,
} from './composer-marker-lines'

const MANAGED_INCLUDE_ID = /^wf-[A-Za-z0-9_-]+$/

export interface IncludedFileMarkerMatch {
  docId: string
  path: string
  markerId: string
  from: number
  to: number
}

export interface IncludeExtractorCandidate {
  docId: string
  path: string
  includeMarkerId?: string | null
}

export interface IncludedFileReference {
  docId: string
  path: string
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

function getLineStart(text: string, index: number) {
  const lineStart = text.lastIndexOf('\n', Math.max(0, index - 1))
  return lineStart === -1 ? 0 : lineStart + 1
}

function getIncludeArgumentNode(node: SyntaxNode) {
  if (node.type.name === 'Input') {
    return node.getChild('InputArgument')
  }

  if (node.type.name === 'Include') {
    return node.getChild('IncludeArgument')
  }

  if (node.type.name === 'Subfile') {
    return node.getChild('SubfileArgument')
  }

  return null
}

function getFilePathArgumentText(text: string, node: SyntaxNode) {
  const argumentNode = getIncludeArgumentNode(node)
  const filePathNode =
    argumentNode?.getChild('FilePathArgument') ??
    argumentNode?.getChild('BareFilePathArgument')

  if (!filePathNode) {
    return null
  }

  const contentNode =
    filePathNode.getChild('LiteralArgContent') ??
    filePathNode.getChild('SpaceDelimitedLiteralArgContent')

  if (contentNode) {
    return text.slice(contentNode.from, contentNode.to).trim()
  }

  return text
    .slice(filePathNode.from, filePathNode.to)
    .replace(/^\{|\}$/g, '')
    .trim()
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

function getMarkerInsertionText(
  text: string,
  insertionPoint: number,
  id: string
) {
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
  includedDocs: Array<Pick<IncludeExtractorCandidate, 'docId' | 'path'>>,
  tree: Tree = parseLatex(text)
) {
  const knownPaths = new Set(
    includedDocs.flatMap(doc => getPathVariants(doc.path))
  )
  const markersByLineStart = new Map(
    scanIncludeMarkerLines(text).map(marker => [marker.from, marker])
  )
  const commandLines: IncludeCommandLine[] = []

  tree.iterate({
    enter: nodeRef => {
      if (
        nodeRef.type.name !== 'Input' &&
        nodeRef.type.name !== 'Include' &&
        nodeRef.type.name !== 'Subfile'
      ) {
        return true
      }

      const filePath = getFilePathArgumentText(text, nodeRef.node)
      if (!filePath) {
        return false
      }

      const lineStart = getLineStart(text, nodeRef.from)
      const lineEnd = getLineEnd(text, nodeRef.to)
      const markerLineStart =
        lineEnd < text.length ? lineEnd + 1 : text.length + 1
      commandLines.push({
        from: lineStart,
        to: lineEnd,
        resolvedPath: resolveIncludedPath(hostPath, filePath, knownPaths),
        marker: markersByLineStart.get(markerLineStart) ?? null,
      })

      return false
    },
  })

  return commandLines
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
      to: commandLine.to,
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
    })
  }

  return references
}

export function createIncludeStructureExtractor(params: {
  hostPath: string
  candidates: IncludeExtractorCandidate[]
}): LatexStructureExtractor {
  return {
    name: 'includes',
    extract(context, state) {
      const includedFiles = extractIncludedFileMarkers(
        context.text,
        params.hostPath,
        params.candidates,
        context.tree
      ).map(match => ({
        docId: match.docId,
        markerId: match.markerId,
        from: match.from,
        to: match.to,
      }))
      state.includedFiles = [...state.includedFiles, ...includedFiles]
    },
  }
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

export function getIncludeMarkerFixChanges(
  text: string,
  hostPath: string,
  includedDocs: IncludeExtractorCandidate[],
  tree?: Tree
) {
  const changes: Array<{ from: number; to?: number; insert: string }> = []
  const commandLines = scanIncludeCommands(text, hostPath, includedDocs, tree)
  const docsByPath = new Map(
    includedDocs.flatMap(doc =>
      getPathVariants(doc.path).map(variant => [variant, doc] as const)
    )
  )
  const attachedMarkerStarts = new Set<number>()
  const usedIds = new Set<string>()

  for (const commandLine of commandLines) {
    const matchedDoc = commandLine.resolvedPath
      ? docsByPath.get(commandLine.resolvedPath)
      : null
    if (!matchedDoc) {
      continue
    }

    const currentId = commandLine.marker?.id
    const nextId = createUniqueIncludeId(usedIds, currentId)
    const insertionPoint =
      commandLine.to === text.length ? text.length : commandLine.to + 1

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
