import type { Tree } from '@lezer/common'
import {
  formatContentEndMarker,
  formatContentStartMarker,
  isBlockEnvironmentEndMarker,
  isContentEndMarker,
  isIncludeMarkerLine,
  isSectionMarkerLine,
  parseBlockEnvironmentStartMarker,
  parseContentStartMarker,
  scanLines,
} from '../markers/composer-marker-lines'
import {
  createComposerBlockIdPlaceholder,
  type ComposerShortIdPrefix,
} from '../markers/composer-block-id-pool'
import { findCompleteUncommentedLatexEnvironments } from './comments'
import {
  getLatexListEnvironmentRanges,
  LATEX_LIST_ENVIRONMENT_PATTERN,
  normalizeListEnvironmentBlankLines,
} from './list-environments'
import { rangeContainsPosition, type TextRange } from '../source/source-text-changes'

export type { TextRange } from '../source/source-text-changes'

export interface LatexParagraphRun extends TextRange {
  indent: string
}

export interface ParagraphWrappingChange {
  sourceId: string
  from: number
  to: number
  insert: string
}

const EXCLUDED_COMMAND_NODE_NAMES = new Set([
  'SectioningCommand',
  'Label',
  'Input',
  'Include',
  'Subfile',
  'Author',
  'Maketitle',
])

const EXCLUDED_COMMAND_NAMES = ['balance']

const EXCLUDED_COMMAND_PATTERN = new RegExp(
  `^\\\\(?:${EXCLUDED_COMMAND_NAMES.join('|')})\\b`
)

const EXCLUDED_ENVIRONMENT_NAMES = ['IEEEkeywords']

const PREAMBLE_CONFIGURATION_COMMAND_NAMES = [
  'documentclass',
  'usepackage',
  'newcommand',
  'renewcommand',
  'providecommand',
  'DeclareMathOperator',
  'def',
  'let',
  'setlength',
  'addtolength',
  'definecolor',
  'bibliography',
  'bibliographystyle',
]

const PREAMBLE_CONFIGURATION_LINE_PATTERN = new RegExp(
  `^\\s*\\\\(?:${PREAMBLE_CONFIGURATION_COMMAND_NAMES.join('|')})\\b`
)

function clampRange(text: string, range: TextRange): TextRange | null {
  const from = Math.max(0, Math.min(text.length, range.from))
  const to = Math.max(0, Math.min(text.length, range.to))
  if (from >= to) return null
  return { from, to }
}

function getLineStart(text: string, index: number) {
  const lineStart = text.lastIndexOf('\n', Math.max(0, index - 1))
  return lineStart === -1 ? 0 : lineStart + 1
}

function getLineEnd(text: string, index: number) {
  const lineEnd = text.indexOf('\n', index)
  return lineEnd === -1 ? text.length : lineEnd
}

function getLineIndent(text: string, index: number) {
  const lineStart = getLineStart(text, index)
  return text.slice(lineStart, getLineEnd(text, lineStart)).match(/^[ \t]*/)?.[0] ?? ''
}

function isPreambleConfigurationLine(lineText: string) {
  return PREAMBLE_CONFIGURATION_LINE_PATTERN.test(lineText)
}

function isPureCommentLine(lineText: string) {
  return /^\s*%/.test(lineText)
}

function isMarkerLine(lineText: string) {
  return Boolean(
    parseContentStartMarker(lineText) ||
      isContentEndMarker(lineText) ||
      parseBlockEnvironmentStartMarker(lineText) ||
      isBlockEnvironmentEndMarker(lineText) ||
      isSectionMarkerLine(lineText) ||
      isIncludeMarkerLine(lineText)
  )
}

function addRange(ranges: TextRange[], text: string, range: TextRange) {
  const clamped = clampRange(text, range)
  if (clamped) ranges.push(clamped)
}

function mergeRanges(ranges: TextRange[]) {
  const sorted = [...ranges].sort((left, right) => left.from - right.from)
  const merged: TextRange[] = []

  for (const range of sorted) {
    const previous = merged[merged.length - 1]
    if (!previous || range.from > previous.to) {
      merged.push({ ...range })
      continue
    }
    previous.to = Math.max(previous.to, range.to)
  }

  return merged
}

function collectDocumentBodyRanges(text: string, tree: Tree) {
  const ranges: TextRange[] = []

  tree.iterate({
    enter: nodeRef => {
      if (nodeRef.type.name !== 'DocumentEnvironment') {
        return true
      }

      const beginEnv = nodeRef.node.getChild('BeginEnv')
      const endEnv = nodeRef.node.getChild('EndEnv')
      if (beginEnv && endEnv && beginEnv.to <= endEnv.from) {
        addRange(ranges, text, {
          from: beginEnv.to,
          to: endEnv.from,
        })
      }
      return false
    },
  })

  return ranges
}

export function getLatexDocumentBodyRanges(text: string, tree: Tree) {
  return collectDocumentBodyRanges(text, tree)
}

function collectLineExclusionRanges(text: string) {
  const ranges: TextRange[] = []
  let protectedBlockFrom: number | null = null

  for (const line of scanLines(text)) {
    const startMarker =
      parseContentStartMarker(line.text) ??
      parseBlockEnvironmentStartMarker(line.text)

    if (startMarker) {
      if (protectedBlockFrom !== null) {
        addRange(ranges, text, { from: protectedBlockFrom, to: line.from })
      }
      protectedBlockFrom = line.from
      continue
    }

    if (protectedBlockFrom !== null) {
      if (
        isContentEndMarker(line.text) ||
        isBlockEnvironmentEndMarker(line.text)
      ) {
        addRange(ranges, text, {
          from: protectedBlockFrom,
          to: line.to,
        })
        protectedBlockFrom = null
      }
      continue
    }

    if (
      isMarkerLine(line.text) ||
      isPreambleConfigurationLine(line.text)
    ) {
      addRange(ranges, text, {
        from: line.from,
        to: line.to,
      })
    }
  }

  if (protectedBlockFrom !== null) {
    addRange(ranges, text, {
      from: protectedBlockFrom,
      to: text.length,
    })
  }

  return ranges
}

function collectTreeExclusionRanges(text: string, tree: Tree) {
  const ranges: TextRange[] = []

  tree.iterate({
    enter: nodeRef => {
      if (EXCLUDED_COMMAND_NODE_NAMES.has(nodeRef.type.name)) {
        addRange(ranges, text, {
          from: nodeRef.from,
          to: nodeRef.to,
        })
        return false
      }

      if (
        nodeRef.type.name === 'UnknownCommand' &&
        EXCLUDED_COMMAND_PATTERN.test(text.slice(nodeRef.from, nodeRef.to))
      ) {
        addRange(ranges, text, {
          from: nodeRef.from,
          to: nodeRef.to,
        })
        return false
      }

      return true
    },
  })

  for (const environment of [
    ...findCompleteUncommentedLatexEnvironments(text, 'figure\\*?'),
    ...findCompleteUncommentedLatexEnvironments(text, 'table\\*?'),
    ...EXCLUDED_ENVIRONMENT_NAMES.flatMap(environmentName =>
      findCompleteUncommentedLatexEnvironments(text, environmentName)
    ),
    ...findCompleteUncommentedLatexEnvironments(
      text,
      LATEX_LIST_ENVIRONMENT_PATTERN
    ).filter(environmentRange =>
      rangeContainsParagraphMarker(text, environmentRange)
    ),
  ]) {
    addRange(ranges, text, environment)
  }

  return ranges
}

function rangeContainsParagraphMarker(text: string, range: TextRange) {
  for (const line of scanLines(text)) {
    if (line.from <= range.from) continue
    if (line.from >= range.to) break
    if (parseContentStartMarker(line.text) || isContentEndMarker(line.text)) {
      return true
    }
  }

  return false
}

function trimRunRange(text: string, range: TextRange): TextRange | null {
  let from = range.from
  let to = range.to

  while (from < to && (text[from] === '\n' || text[from] === '\r')) {
    from += 1
  }
  if (from > 0 && text[from - 1] !== '\n') {
    while (from < to && (text[from] === ' ' || text[from] === '\t')) {
      from += 1
    }
  }

  while (to > from && /\s/.test(text[to - 1])) {
    to -= 1
  }

  if (from >= to || text.slice(from, to).trim() === '') {
    return null
  }

  return { from, to }
}

function hasParagraphContent(text: string, range: TextRange) {
  return scanLines(text.slice(range.from, range.to)).some(line => {
    const lineText = line.text.trim()
    return lineText !== '' && !isPureCommentLine(lineText)
  })
}

function splitCandidateSegment(
  text: string,
  segment: TextRange,
  nonBreakingBlankLineRanges: TextRange[]
) {
  const runs: TextRange[] = []
  const segmentText = text.slice(segment.from, segment.to)
  const blankLinePattern = /[ \t]*(?:\r?\n[ \t]*){2,}/g
  let from = segment.from
  let match: RegExpExecArray | null

  while ((match = blankLinePattern.exec(segmentText))) {
    if (
      rangeContainsPosition(
        nonBreakingBlankLineRanges,
        segment.from + match.index
      )
    ) {
      continue
    }

    const to = segment.from + match.index
    const trimmed = trimRunRange(text, { from, to })
    if (trimmed && hasParagraphContent(text, trimmed)) runs.push(trimmed)
    from = segment.from + match.index + match[0].length
  }

  const trimmed = trimRunRange(text, { from, to: segment.to })
  if (trimmed && hasParagraphContent(text, trimmed)) runs.push(trimmed)

  return runs
}

function rangesOverlap(left: TextRange, right: TextRange) {
  return left.from < right.to && left.to > right.from
}

export function findUnmarkedLatexParagraphRuns(
  text: string,
  params: {
    tree: Tree
    scanRanges: TextRange[]
    changedRange?: TextRange
  }
) {
  const scanRanges = params.scanRanges
    .map(range => clampRange(text, range))
    .filter((range): range is TextRange => Boolean(range))

  if (scanRanges.length === 0) return []

  const excludedRanges = mergeRanges([
    ...collectLineExclusionRanges(text),
    ...collectTreeExclusionRanges(text, params.tree),
  ])
  const listEnvironmentRanges = getLatexListEnvironmentRanges(text)
  const runs: LatexParagraphRun[] = []

  for (const scanRange of scanRanges) {
    let from = scanRange.from

    for (const excludedRange of excludedRanges) {
      if (excludedRange.to <= from) continue
      if (excludedRange.from >= scanRange.to) break

      if (excludedRange.from > from) {
        for (const run of splitCandidateSegment(
          text,
          {
            from,
            to: Math.min(excludedRange.from, scanRange.to),
          },
          listEnvironmentRanges
        )) {
          if (!params.changedRange || rangesOverlap(run, params.changedRange)) {
            runs.push({
              ...run,
              indent: getLineIndent(text, run.from),
            })
          }
        }
      }

      from = Math.max(from, excludedRange.to)
      if (from >= scanRange.to) break
    }

    if (from < scanRange.to) {
      for (const run of splitCandidateSegment(
        text,
        {
          from,
          to: scanRange.to,
        },
        listEnvironmentRanges
      )) {
        if (!params.changedRange || rangesOverlap(run, params.changedRange)) {
          runs.push({
            ...run,
            indent: getLineIndent(text, run.from),
          })
        }
      }
    }
  }

  return runs
}

export function buildParagraphWrappingChanges(
  text: string,
  runs: LatexParagraphRun[],
  allocateBlockId: (prefix: ComposerShortIdPrefix) => string | null = () =>
    createComposerBlockIdPlaceholder(),
  options: {
    suppressLeadingNewlineAt?: ReadonlySet<number>
    normalizeListBlankLines?: boolean
  } = {}
) {
  const changes: ParagraphWrappingChange[] = []

  for (const run of runs) {
    const sourceId = allocateBlockId('para')
    if (!sourceId) continue

    const source = options.normalizeListBlankLines
      ? normalizeListEnvironmentBlankLines(text.slice(run.from, run.to))
      : text.slice(run.from, run.to)
    const startLine = `${run.indent}${formatContentStartMarker(sourceId)}`
    const endLine = `${run.indent}${formatContentEndMarker(sourceId)}`
    const leadingNewline =
      run.from > 0 &&
      text[run.from - 1] !== '\n' &&
      !options.suppressLeadingNewlineAt?.has(run.from)
        ? '\n'
        : ''
    const trailingNewline =
      run.to < text.length && text[run.to] !== '\n' ? '\n' : ''

    changes.push({
      sourceId,
      from: run.from,
      to: run.to,
      insert: `${leadingNewline}${startLine}\n${source}\n${endLine}${trailingNewline}`,
    })
  }

  return changes
}
