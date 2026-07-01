import path from 'path-browserify'
import type { SyntaxNode, Tree } from '@lezer/common'
import type { SectionInfo } from '../../model/extracted-section'
import {
  formatBlockEnvironmentEndMarker,
  formatBlockEnvironmentStartMarker,
  formatContentEndMarker,
  formatContentStartMarker,
  formatIncludeMarker,
  formatSectionMarker,
  getLineEnd,
  isBlockEnvironmentEndMarker,
  isContentEndMarker,
  isIncludeMarkerLine,
  isSectionMarkerLine,
  parseBlockEnvironmentEndMarker,
  parseBlockEnvironmentStartMarker,
  parseContentEndMarker,
  parseContentStartMarker,
  parseIncludeMarker,
  parseSectionMarker,
  scanLines,
  type ComposerMarkerLine,
  type SectionMarkerKind,
} from '../composer-marker-lines'
import {
  createComposerBlockIdPlaceholder,
  type ComposerShortIdPrefix,
} from '../composer-block-id-pool'
import {
  buildParagraphWrappingChanges,
  findUnmarkedLatexParagraphRuns,
  type TextRange,
} from '../../latex/paragraph-runs'
import {
  findCompleteUncommentedLatexEnvironments,
  rangeContainsCompleteUncommentedLatexEnvironment,
} from '../../latex/comments'
import { LATEX_LIST_ENVIRONMENT_PATTERN } from '../../latex/list-environments'
import { parseLatex } from '../../latex/structure-extraction'
import type { IncludeExtractorCandidate } from '../include-markers'

export interface MarkerNormalizationChange {
  from: number
  to?: number
  insert: string
}

export interface MarkerNormalizationParams {
  text: string
  tree?: Tree
  sections?: SectionInfo[]
  hostPath?: string
  includeCandidates?: IncludeExtractorCandidate[]
  allocateMissingIds?: boolean
  normalizeParagraphs?: boolean
  paragraphScanRanges?: TextRange[]
  paragraphChangedRange?: TextRange
  normalizeBlockEnvironments?: Array<'figure' | 'table'>
  normalizeSections?: boolean
  splitSameLineSectionContent?: boolean
  normalizeIncludes?: boolean
}

interface ContentStartMarkerLine extends ComposerMarkerLine {
  id: string | null
}

interface SectionMarkerLine extends ComposerMarkerLine {
  id: string | null
  kind: SectionMarkerKind | null
}

interface IncludeMarkerLine extends ComposerMarkerLine {
  id: string | null
}

interface BlockMarkerLine extends ComposerMarkerLine {
  id: string | null
  type: 'figure' | 'table'
}

interface ContentRegion {
  id: string
  from: number
  to: number
  type: 'paragraph' | 'figure' | 'table'
}

interface ParagraphMarkerLine extends ComposerMarkerLine {
  id: string | null
  marker: 'start' | 'end'
}

interface IncludeCommandLine {
  from: number
  to: number
  resolvedPath: string | null
  marker: IncludeMarkerLine | null
}

function getSectionMarkerKind(level: number): SectionMarkerKind {
  if (level <= 3) return 'sec'
  if (level === 4) return 'subsec'
  return 'subsubsec'
}

function getLineStart(text: string, index: number) {
  const lineStart = text.lastIndexOf('\n', Math.max(0, index - 1))
  return lineStart === -1 ? 0 : lineStart + 1
}

function getLineIndent(text: string, index: number) {
  const lineStart = getLineStart(text, index)
  return (
    text.slice(lineStart, getLineEnd(text, lineStart)).match(/^[ \t]*/)?.[0] ??
    ''
  )
}

function getLineDeleteTo(text: string, lineTo: number) {
  return lineTo < text.length ? lineTo + 1 : lineTo
}

function getMarkerDeletionRange(
  text: string,
  marker: Pick<ComposerMarkerLine, 'from' | 'to'>
) {
  let from = marker.from
  let to = marker.to

  if (text[to] === '\n') {
    to += 1
  } else if (from > 0 && text[from - 1] === '\n') {
    from -= 1
  }

  return { from, to }
}

function isBlankLineText(text: string) {
  return text.trim() === ''
}

function getNextLineRange(text: string, from: number) {
  if (from >= text.length) return null

  const to = getLineEnd(text, from)
  const nextFrom = to < text.length ? to + 1 : to
  return {
    from,
    to,
    nextFrom,
    text: text.slice(from, to),
  }
}

function getPreviousLineRange(text: string, from: number) {
  if (from <= 0) return null

  const previousTo = text[from - 1] === '\n' ? from - 1 : from
  if (previousTo <= 0) return null

  const previousFrom = getLineStart(text, previousTo)
  return {
    from: previousFrom,
    to: previousTo,
    text: text.slice(previousFrom, previousTo),
  }
}

function getParagraphMarkerCleanupDeletionRange(
  text: string,
  marker: ParagraphMarkerLine
) {
  let from = marker.from
  let to = marker.to

  if (text[to] === '\n') {
    to += 1
  }

  while (true) {
    const nextLine = getNextLineRange(text, to)
    if (!nextLine || !isBlankLineText(nextLine.text)) break
    to = nextLine.nextFrom
  }

  if (marker.marker === 'start') {
    while (true) {
      const previousLine = getPreviousLineRange(text, from)
      if (!previousLine || !isBlankLineText(previousLine.text)) break
      from = previousLine.from
    }
  }

  return { from, to }
}

function mergeChanges(changes: MarkerNormalizationChange[]) {
  const sorted = [...changes].sort((left, right) => left.from - right.from)
  const merged: MarkerNormalizationChange[] = []

  for (const change of sorted) {
    const previous = merged[merged.length - 1]
    const changeTo = change.to ?? change.from
    const previousTo = previous?.to ?? previous?.from

    if (
      !previous ||
      previous.insert !== '' ||
      change.insert !== '' ||
      previousTo < change.from
    ) {
      merged.push({ ...change, to: change.to ?? change.from })
      continue
    }

    previous.to = Math.max(previousTo, changeTo)
  }

  return merged
}

function getMarkerInsertionText(
  text: string,
  insertionPoint: number,
  markerLine: string
) {
  const insert = `${markerLine}\n`
  if (
    insertionPoint === text.length &&
    insertionPoint > 0 &&
    text[insertionPoint - 1] !== '\n'
  ) {
    return `\n${insert}`
  }
  return insert
}

function getSectionMarkerPlacement(text: string, sectionTo: number) {
  if (text[sectionTo] === '\n') {
    return {
      insertionPoint: sectionTo + 1,
      markerLineStart: sectionTo + 1,
    }
  }

  return {
    insertionPoint: sectionTo,
    markerLineStart: sectionTo + 1,
  }
}

function getSectionMarkerInsertionText(
  text: string,
  insertionPoint: number,
  markerLine: string
) {
  const leadingNewline =
    insertionPoint > 0 && text[insertionPoint - 1] !== '\n' ? '\n' : ''
  return `${leadingNewline}${markerLine}\n`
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
      if (knownPaths.has(variant)) return variant
    }
  }

  return null
}

function rangesOverlap(left: TextRange, right: TextRange) {
  return left.from < right.to && left.to > right.from
}

function getIncludeArgumentNode(node: SyntaxNode) {
  if (node.type.name === 'Input') return node.getChild('InputArgument')
  if (node.type.name === 'Include') return node.getChild('IncludeArgument')
  if (node.type.name === 'Subfile') return node.getChild('SubfileArgument')
  return null
}

function getFilePathArgumentText(text: string, node: SyntaxNode) {
  const argumentNode = getIncludeArgumentNode(node)
  const filePathNode =
    argumentNode?.getChild('FilePathArgument') ??
    argumentNode?.getChild('BareFilePathArgument')

  if (!filePathNode) return null

  const contentNode =
    filePathNode.getChild('LiteralArgContent') ??
    filePathNode.getChild('SpaceDelimitedLiteralArgContent')

  if (contentNode) return text.slice(contentNode.from, contentNode.to).trim()

  return text
    .slice(filePathNode.from, filePathNode.to)
    .replace(/^\{|\}$/g, '')
    .trim()
}

export class MarkerNormalizationVisitor {
  private readonly text: string
  private readonly tree: Tree
  private readonly sections: SectionInfo[]
  private readonly hostPath?: string
  private readonly includeCandidates: IncludeExtractorCandidate[]
  private readonly allocateMissingIds: boolean
  private readonly normalizeParagraphs: boolean
  private readonly paragraphScanRanges: TextRange[]
  private readonly paragraphChangedRange?: TextRange
  private readonly normalizeBlockEnvironments: Array<'figure' | 'table'>
  private readonly normalizeSections: boolean
  private readonly splitSameLineSectionContent: boolean
  private readonly normalizeIncludes: boolean
  private readonly lines: ComposerMarkerLine[]
  private readonly sectionMarkers: SectionMarkerLine[] = []
  private readonly includeMarkers: IncludeMarkerLine[] = []
  private readonly contentRegions: ContentRegion[] = []
  private readonly includeCommands: IncludeCommandLine[] = []
  private collected = false

  constructor(params: MarkerNormalizationParams) {
    this.text = params.text
    this.tree = params.tree ?? parseLatex(params.text)
    this.sections = params.sections ?? []
    this.hostPath = params.hostPath
    this.includeCandidates = params.includeCandidates ?? []
    this.allocateMissingIds = params.allocateMissingIds ?? true
    this.normalizeParagraphs = params.normalizeParagraphs ?? false
    this.paragraphScanRanges = params.paragraphScanRanges ?? []
    this.paragraphChangedRange = params.paragraphChangedRange
    this.normalizeBlockEnvironments = params.normalizeBlockEnvironments ?? []
    this.normalizeSections = params.normalizeSections ?? false
    this.splitSameLineSectionContent = params.splitSameLineSectionContent ?? true
    this.normalizeIncludes = params.normalizeIncludes ?? false
    this.lines = scanLines(params.text)
  }

  private allocateBlockId(prefix: ComposerShortIdPrefix) {
    void prefix
    if (!this.allocateMissingIds) {
      return null
    }

    return createComposerBlockIdPlaceholder()
  }

  collect() {
    if (this.collected) return
    this.visitLines()
    if (this.normalizeIncludes && this.hostPath) {
      this.visitTree()
    }
    this.collected = true
  }

  buildChanges() {
    this.collect()
    const changes: MarkerNormalizationChange[] = []

    if (this.normalizeParagraphs) {
      changes.push(...this.buildParagraphMarkerChanges())
    }

    for (const type of this.normalizeBlockEnvironments) {
      changes.push(...this.buildBlockEnvironmentMarkerChanges(type))
    }

    if (this.normalizeSections) {
      changes.push(...this.buildSectionMarkerChanges())
    }

    if (this.normalizeIncludes && this.hostPath) {
      changes.push(...this.buildIncludeMarkerChanges())
    }

    changes.sort((left, right) => right.from - left.from)
    return changes
  }

  private visitLines() {
    let currentRegion: {
      id: string
      from: number
      type: ContentRegion['type']
    } | null = null

    for (let i = 0; i < this.lines.length; i++) {
      const line = this.lines[i]
      const contentStartMarker = parseContentStartMarker(line.text)
      const environmentStartMarker = parseBlockEnvironmentStartMarker(line.text)
      const isSectionMarker = isSectionMarkerLine(line.text)
      const isIncludeMarker = isIncludeMarkerLine(line.text)
      const sectionMarker = isSectionMarker ? parseSectionMarker(line.text) : null
      const includeMarker = isIncludeMarker ? parseIncludeMarker(line.text) : null

      if (isSectionMarker) {
        this.sectionMarkers.push({
          ...line,
          id: sectionMarker?.id ?? null,
          kind: sectionMarker?.kind ?? null,
        })
      }

      if (isIncludeMarker) {
        this.includeMarkers.push({
          ...line,
          id: includeMarker?.id ?? null,
        })
      }

      if (contentStartMarker) {
        if (i + 1 < this.lines.length) {
          currentRegion = {
            id: contentStartMarker.id,
            from: line.to + 1,
            type: 'paragraph',
          }
        }
      } else if (environmentStartMarker) {
        if (i + 1 < this.lines.length) {
          currentRegion = {
            id: environmentStartMarker.id,
            from: line.to + 1,
            type: environmentStartMarker.type,
          }
        }
      } else if (isContentEndMarker(line.text) || isBlockEnvironmentEndMarker(line.text)) {
        if (currentRegion !== null) {
          const endMarker =
            parseContentEndMarker(line.text) ??
            parseBlockEnvironmentEndMarker(line.text)
          if (endMarker?.id !== currentRegion.id) {
            currentRegion = null
            continue
          }
          const regionEnd = line.from > 0 ? line.from - 1 : line.from
          if (regionEnd >= currentRegion.from) {
            this.contentRegions.push({ ...currentRegion, to: regionEnd })
          }
          currentRegion = null
        }
      }
    }
  }

  private visitTree() {
    if (!this.hostPath) return

    const knownPaths = new Set(
      this.includeCandidates.flatMap(doc => getPathVariants(doc.path))
    )
    const markersByLineStart = new Map(
      this.includeMarkers.map(marker => [marker.from, marker])
    )
    const visitedIncludeCommandLineStarts = new Set<number>()

    this.tree.iterate({
      enter: nodeRef => {
        if (
          nodeRef.type.name !== 'Input' &&
          nodeRef.type.name !== 'Include' &&
          nodeRef.type.name !== 'Subfile'
        ) {
          return true
        }

        const filePath = getFilePathArgumentText(this.text, nodeRef.node)
        if (!filePath) return false

        const lineStart = getLineStart(this.text, nodeRef.from)
        const lineEnd = getLineEnd(this.text, nodeRef.to)
        if (visitedIncludeCommandLineStarts.has(lineStart)) {
          return false
        }
        visitedIncludeCommandLineStarts.add(lineStart)

        const markerLineStart =
          lineEnd < this.text.length ? lineEnd + 1 : this.text.length + 1
        this.includeCommands.push({
          from: lineStart,
          to: lineEnd,
          resolvedPath: resolveIncludedPath(this.hostPath!, filePath, knownPaths),
          marker: markersByLineStart.get(markerLineStart) ?? null,
        })

        return false
      },
    })
  }

  private buildParagraphMarkerChanges() {
    const changes: MarkerNormalizationChange[] = []
    let currentStart: ContentStartMarkerLine | null = null
    const listMarkerCleanup = this.buildListEnvironmentParagraphMarkerCleanup()

    for (const line of this.lines) {
      const startMarker = parseContentStartMarker(line.text)
      if (startMarker) {
        if (listMarkerCleanup.deletedMarkerLineStarts.has(line.from)) {
          continue
        }
        currentStart = { ...line, id: startMarker.id }
        continue
      }

      if (!currentStart) continue

      const endMarker = parseContentEndMarker(line.text)
      if (!endMarker) continue
      if (listMarkerCleanup.deletedMarkerLineStarts.has(line.from)) {
        continue
      }

      const nextId = currentStart.id ?? endMarker.id ?? this.allocateBlockId('para')
      if (!nextId) {
        currentStart = null
        continue
      }
      if (
        currentStart.id !== nextId ||
        currentStart.text.trim() !== formatContentStartMarker(nextId)
      ) {
        changes.push({
          from: currentStart.from,
          to: currentStart.to,
          insert: formatContentStartMarker(nextId),
        })
      }
      if (
        endMarker.id !== nextId ||
        line.text.trim() !== formatContentEndMarker(nextId)
      ) {
        changes.push({
          from: line.from,
          to: line.to,
          insert: formatContentEndMarker(nextId),
        })
      }
      currentStart = null
    }

    changes.push(...listMarkerCleanup.changes)

    if (this.paragraphScanRanges.length > 0) {
      const sameLineSectionBoundaries = new Set(
        this.sections
          .filter(section => this.text[section.to] !== '\n')
          .map(section => section.to)
      )
      const runs = findUnmarkedLatexParagraphRuns(this.text, {
        tree: this.tree,
        scanRanges: this.paragraphScanRanges,
        changedRange: this.paragraphChangedRange,
      })
      changes.push(
        ...buildParagraphWrappingChanges(
          this.text,
          runs,
          prefix => this.allocateBlockId(prefix),
          {
            suppressLeadingNewlineAt: sameLineSectionBoundaries,
            normalizeListBlankLines: true,
          }
        )
      )
    }

    return changes
  }

  private getParagraphMarkerLines() {
    const markerLines: ParagraphMarkerLine[] = []

    for (const line of this.lines) {
      const startMarker = parseContentStartMarker(line.text)
      if (startMarker) {
        markerLines.push({
          ...line,
          id: startMarker.id,
          marker: 'start',
        })
        continue
      }

      const endMarker = parseContentEndMarker(line.text)
      if (endMarker) {
        markerLines.push({
          ...line,
          id: endMarker.id,
          marker: 'end',
        })
      }
    }

    return markerLines
  }

  private findOpenParagraphStartBefore(
    markerLines: ParagraphMarkerLine[],
    position: number,
    deletedMarkerLineStarts: Set<number>
  ) {
    let currentStart: ParagraphMarkerLine | null = null

    for (const marker of markerLines) {
      if (marker.from >= position) break
      if (deletedMarkerLineStarts.has(marker.from)) continue

      if (marker.marker === 'start') {
        currentStart = marker
      } else if (marker.marker === 'end') {
        currentStart = null
      }
    }

    return currentStart
  }

  private buildListEnvironmentParagraphMarkerCleanup() {
    if (this.paragraphScanRanges.length === 0) {
      return {
        changes: [],
        deletedMarkerLineStarts: new Set<number>(),
      }
    }

    const listEnvironmentRanges = findCompleteUncommentedLatexEnvironments(
      this.text,
      LATEX_LIST_ENVIRONMENT_PATTERN
    ).filter(environmentRange =>
      this.paragraphScanRanges.some(scanRange =>
        rangesOverlap(environmentRange, scanRange)
      )
    )
    const markerLines = this.getParagraphMarkerLines()
    const deletedMarkerLineStarts = new Set<number>()
    const changes: MarkerNormalizationChange[] = []

    for (const environmentRange of listEnvironmentRanges) {
      const hasOpenStartBefore = Boolean(
        this.findOpenParagraphStartBefore(
          markerLines,
          environmentRange.from,
          new Set()
        )
      )
      let deletedMarkersInEnvironment = false
      let hasUnclosedDeletedStart = false

      for (const marker of markerLines) {
        if (marker.from <= environmentRange.from) {
          continue
        }

        if (marker.from < environmentRange.to) {
          deletedMarkerLineStarts.add(marker.from)
          deletedMarkersInEnvironment = true
          hasUnclosedDeletedStart = marker.marker === 'start'
          continue
        }

        if (marker.from >= environmentRange.to) {
          if (
            !hasOpenStartBefore &&
            hasUnclosedDeletedStart &&
            marker.marker === 'end'
          ) {
            deletedMarkerLineStarts.add(marker.from)
          }
          break
        }
      }

      if (deletedMarkersInEnvironment) {
        for (const line of this.lines) {
          if (line.from <= environmentRange.from) continue
          if (line.from >= environmentRange.to) break
          if (!isBlankLineText(line.text)) continue

          const range = getMarkerDeletionRange(this.text, line)
          changes.push({
            from: range.from,
            to: range.to,
            insert: '',
          })
        }
      }

      if (!hasOpenStartBefore && deletedMarkersInEnvironment) {
        const id = this.allocateBlockId('para')
        const indent = getLineIndent(this.text, environmentRange.from)
        if (id) {
          changes.push({
            from: environmentRange.from,
            insert: `${indent}${formatContentStartMarker(id)}\n`,
          })
          changes.push({
            from: environmentRange.to,
            insert: `\n${indent}${formatContentEndMarker(id)}`,
          })
        }
      }
    }

    for (const marker of markerLines) {
      if (!deletedMarkerLineStarts.has(marker.from)) continue

      const range = getParagraphMarkerCleanupDeletionRange(this.text, marker)
      changes.push({
        from: range.from,
        to: range.to,
        insert: '',
      })
    }

    return {
      changes: mergeChanges(changes),
      deletedMarkerLineStarts,
    }
  }

  private buildBlockEnvironmentMarkerChanges(type: 'figure' | 'table') {
    const prefix = type === 'figure' ? 'fig' : 'tbl'
    const envName = type === 'figure' ? 'figure\\*?' : 'table\\*?'
    const changes: MarkerNormalizationChange[] = []
    const typedRegions = this.contentRegions.filter(region => region.type === type)
    let currentStart: BlockMarkerLine | null = null

    for (const line of this.lines) {
      const startMarker = parseBlockEnvironmentStartMarker(line.text)
      if (startMarker?.type === type) {
        currentStart = { ...line, ...startMarker }
        continue
      }

      if (!currentStart) continue

      const endMarker = parseBlockEnvironmentEndMarker(line.text)
      if (endMarker?.type !== type) continue

      const regionFrom = currentStart.to + 1
      const regionTo = line.from > regionFrom ? line.from - 1 : regionFrom
      if (
        !rangeContainsCompleteUncommentedLatexEnvironment(
          this.text,
          envName,
          regionFrom,
          regionTo
        )
      ) {
        changes.push({
          from: line.from,
          to: getLineDeleteTo(this.text, line.to),
          insert: '',
        })
        changes.push({
          from: currentStart.from,
          to: getLineDeleteTo(this.text, currentStart.to),
          insert: '',
        })
        currentStart = null
        continue
      }

      const nextId = currentStart.id ?? endMarker.id ?? this.allocateBlockId(prefix)
      if (!nextId) {
        currentStart = null
        continue
      }
      if (
        currentStart.id !== nextId ||
        currentStart.text.trim() !== formatBlockEnvironmentStartMarker(nextId, type)
      ) {
        changes.push({
          from: currentStart.from,
          to: currentStart.to,
          insert: formatBlockEnvironmentStartMarker(nextId, type),
        })
      }
      if (
        endMarker.id !== nextId ||
        line.text.trim() !== formatBlockEnvironmentEndMarker(nextId, type)
      ) {
        changes.push({
          from: line.from,
          to: line.to,
          insert: formatBlockEnvironmentEndMarker(nextId, type),
        })
      }
      currentStart = null
    }

    for (const environment of findCompleteUncommentedLatexEnvironments(
      this.text,
      envName
    )) {
      const { from, to } = environment
      if (typedRegions.some(region => region.from <= from && region.to >= to)) {
        continue
      }

      const previousLineStart = getLineStart(this.text, Math.max(0, from - 1))
      const previousLineEnd =
        from > 0 ? getLineEnd(this.text, previousLineStart) : 0
      const previousLine =
        from > 0 ? this.text.slice(previousLineStart, previousLineEnd) : ''
      const nextLineStart =
        to < this.text.length && this.text[to] === '\n' ? to + 1 : to
      const nextLineEnd = getLineEnd(this.text, nextLineStart)
      const nextLine =
        nextLineStart < this.text.length
          ? this.text.slice(nextLineStart, nextLineEnd)
          : ''

      const startMarker = parseBlockEnvironmentStartMarker(previousLine)
      const endMarker = parseBlockEnvironmentEndMarker(nextLine)
      if (startMarker?.type === type && endMarker?.type === type) continue

      const id = this.allocateBlockId(prefix)
      if (!id) continue

      changes.push({
        from,
        insert: `${formatBlockEnvironmentStartMarker(id, type)}\n`,
      })
      changes.push({
        from: to,
        insert: `\n${formatBlockEnvironmentEndMarker(id, type)}`,
      })
    }

    return changes
  }

  private buildSectionMarkerChanges() {
    const changes: MarkerNormalizationChange[] = []
    const markersByLineStart = new Map(
      this.sectionMarkers.map(marker => [marker.from, marker])
    )
    const attachedMarkerStarts = new Set<number>()

    for (const section of this.sections) {
      if (
        !this.splitSameLineSectionContent &&
        section.to < this.text.length &&
        this.text[section.to] !== '\n'
      ) {
        continue
      }

      const { insertionPoint, markerLineStart } = getSectionMarkerPlacement(
        this.text,
        section.to
      )
      const marker = markersByLineStart.get(markerLineStart)
      const currentId = marker?.id
      const kind = getSectionMarkerKind(section.level)
      const nextId = currentId ?? this.allocateBlockId(kind)

      if (!marker) {
        if (!nextId) continue

        changes.push({
          from: insertionPoint,
          insert: getSectionMarkerInsertionText(
            this.text,
            insertionPoint,
            formatSectionMarker(nextId, kind)
          ),
        })
        continue
      }

      attachedMarkerStarts.add(marker.from)
      if (!nextId) {
        const { from, to } = getMarkerDeletionRange(this.text, marker)
        changes.push({ from, to, insert: '' })
        continue
      }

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

    for (const marker of this.sectionMarkers) {
      if (attachedMarkerStarts.has(marker.from)) continue

      const { from, to } = getMarkerDeletionRange(this.text, marker)
      changes.push({ from, to, insert: '' })
    }

    return changes
  }

  private buildIncludeMarkerChanges() {
    const changes: MarkerNormalizationChange[] = []
    const docsByPath = new Map(
      this.includeCandidates.flatMap(doc =>
        getPathVariants(doc.path).map(variant => [variant, doc] as const)
      )
    )
    const attachedMarkerStarts = new Set<number>()

    for (const commandLine of this.includeCommands) {
      const matchedDoc = commandLine.resolvedPath
        ? docsByPath.get(commandLine.resolvedPath)
        : null
      if (!matchedDoc) continue

      const currentId = commandLine.marker?.id
      const nextId = currentId ?? this.allocateBlockId('file')
      const insertionPoint =
        commandLine.to === this.text.length ? this.text.length : commandLine.to + 1

      if (!commandLine.marker) {
        if (!nextId) continue

        changes.push({
          from: insertionPoint,
          insert: getMarkerInsertionText(
            this.text,
            insertionPoint,
            formatIncludeMarker(nextId)
          ),
        })
        continue
      }

      attachedMarkerStarts.add(commandLine.marker.from)
      if (!nextId) {
        const { from, to } = getMarkerDeletionRange(this.text, commandLine.marker)
        changes.push({ from, to, insert: '' })
        continue
      }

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

    for (const marker of this.includeMarkers) {
      if (attachedMarkerStarts.has(marker.from)) continue

      const { from, to } = getMarkerDeletionRange(this.text, marker)
      changes.push({ from, to, insert: '' })
    }

    return changes
  }
}

export function getMarkerNormalizationChanges(
  params: MarkerNormalizationParams
) {
  return new MarkerNormalizationVisitor(params).buildChanges()
}
