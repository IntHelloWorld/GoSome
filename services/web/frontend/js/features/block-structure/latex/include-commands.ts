import path from 'path-browserify'
import type { SyntaxNode, Tree } from '@lezer/common'
import { parser } from '../../source-editor/lezer-latex/latex.mjs'
import {
  getLineEnd,
  isIncludeMarkerLine,
  parseIncludeMarker,
  scanLines,
} from '../markers/composer-marker-lines'

export interface IncludeExtractorCandidate {
  docId: string
  path: string
  includeMarkerId?: string | null
}

export interface IncludeMarkerLine {
  from: number
  to: number
  text: string
  id: string | null
}

export interface IncludeCommandLine {
  from: number
  to: number
  commandFrom: number
  commandTo: number
  resolvedPath: string | null
  marker: IncludeMarkerLine | null
}

export function getPathVariants(rawPath: string) {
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

export function scanIncludeMarkerLines(text: string) {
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

export function scanIncludeCommands(
  text: string,
  hostPath: string,
  includedDocs: Array<Pick<IncludeExtractorCandidate, 'docId' | 'path'>>,
  tree: Tree = parser.parse(text)
) {
  const knownPaths = new Set(
    includedDocs.flatMap(doc => getPathVariants(doc.path))
  )
  const markersByLineStart = new Map(
    scanIncludeMarkerLines(text).map(marker => [marker.from, marker])
  )
  const commandLines: IncludeCommandLine[] = []
  const visitedIncludeCommandLineStarts = new Set<number>()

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
      if (visitedIncludeCommandLineStarts.has(lineStart)) {
        return false
      }
      visitedIncludeCommandLineStarts.add(lineStart)

      const markerLineStart =
        lineEnd < text.length ? lineEnd + 1 : text.length + 1
      commandLines.push({
        from: lineStart,
        to: lineEnd,
        commandFrom: nodeRef.from,
        commandTo: nodeRef.to,
        resolvedPath: resolveIncludedPath(hostPath, filePath, knownPaths),
        marker: markersByLineStart.get(markerLineStart) ?? null,
      })

      return false
    },
  })

  return commandLines
}
