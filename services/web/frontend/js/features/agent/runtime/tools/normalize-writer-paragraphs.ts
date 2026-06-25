import { postJSON } from '@/infrastructure/fetch-json'
import { buildReplaceOp } from '@/features/composer/utils/composer-source-edits'
import { clearProjectSourceDocumentCache } from '@/features/block-structure/utils/project-source-documents'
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
} from '@/features/block-structure/utils/composer-marker-lines'
import { createComposerBlockIdPlaceholder } from '@/features/block-structure/utils/composer-block-id-pool'
import type { AgentOperation } from '../../types/agent'
import type { EnsureSourceDocumentAccess } from './types'
import { ERROR_TYPE, fatalAgentError } from '../agent-errors'

interface ComposerSourceOpsResult {
  ok: true
  changedDocIds: string[]
  versions: Record<string, number>
  allocatedIds: Record<string, string>
}

interface CandidateRun {
  from: number
  to: number
  indent: string
  overlapsChangedRange: boolean
}

interface NormalizationChange {
  sourceId: string
  from: number
  to: number
  insert: string
}

interface NormalizeWriterParagraphContext {
  projectId: string
  ensureSourceDocumentAccess: EnsureSourceDocumentAccess
  refreshCurrentDocument: (docId: string, offset: number) => Promise<void>
  refreshComposerDocument: () => Promise<void>
}

function rangesOverlap(fromA: number, toA: number, fromB: number, toB: number) {
  return fromA < toB && toA > fromB
}

function getLineIndent(text: string) {
  return text.match(/^\s*/)?.[0] ?? ''
}

function isPureCommentLine(text: string) {
  return /^\s*%/.test(text)
}

function isBlankLine(text: string) {
  return text.trim() === ''
}

function isStructuralCommandLine(text: string) {
  return /^\s*\\(?:part|chapter|section|subsection|subsubsection|paragraph|subparagraph)\s*\*?(?:\s*(?:\[.*\])?\s*\{.*)?\s*$/.test(
    text
  )
}

function isPreambleCommandLine(text: string) {
  return /^\s*\\(?:documentclass|usepackage|newcommand|renewcommand|providecommand|DeclareMathOperator|def|let|setlength|addtolength|definecolor|bibliography|bibliographystyle|label)\b/.test(
    text
  )
}

function getEnvironmentName(text: string, command: 'begin' | 'end') {
  return text.match(new RegExp(`^\\s*\\\\${command}\\{([^}]+)\\}`))?.[1] ?? null
}

function isExcludedEnvironmentName(name: string | null) {
  return (
    name === 'figure' ||
    name === 'figure*' ||
    name === 'table' ||
    name === 'table*'
  )
}

function isMarkerLine(text: string) {
  return Boolean(
    parseContentStartMarker(text) ||
      isContentEndMarker(text) ||
      parseBlockEnvironmentStartMarker(text) ||
      isBlockEnvironmentEndMarker(text) ||
      isSectionMarkerLine(text) ||
      isIncludeMarkerLine(text)
  )
}

function shouldBreakParagraphRun(text: string) {
  return (
    isBlankLine(text) ||
    isMarkerLine(text) ||
    isPureCommentLine(text) ||
    isStructuralCommandLine(text) ||
    isPreambleCommandLine(text)
  )
}

function findUnmarkedParagraphRuns(
  text: string,
  changedFrom: number,
  changedTo: number
) {
  const runs: CandidateRun[] = []
  let currentRun: CandidateRun | null = null
  let protectedBlockId: string | null = null
  let excludedEnvironment: string | null = null

  const finishRun = () => {
    if (currentRun?.overlapsChangedRange) {
      runs.push(currentRun)
    }
    currentRun = null
  }

  for (const line of scanLines(text)) {
    const startMarker =
      parseContentStartMarker(line.text) ??
      parseBlockEnvironmentStartMarker(line.text)
    if (startMarker) {
      finishRun()
      protectedBlockId = startMarker.id
      continue
    }

    if (protectedBlockId) {
      if (
        isContentEndMarker(line.text) ||
        isBlockEnvironmentEndMarker(line.text)
      ) {
        protectedBlockId = null
      }
      continue
    }

    const beginEnvironment = getEnvironmentName(line.text, 'begin')
    if (isExcludedEnvironmentName(beginEnvironment)) {
      finishRun()
      excludedEnvironment = beginEnvironment
      continue
    }

    if (excludedEnvironment) {
      const endEnvironment = getEnvironmentName(line.text, 'end')
      if (endEnvironment === excludedEnvironment) {
        excludedEnvironment = null
      }
      continue
    }

    if (shouldBreakParagraphRun(line.text)) {
      finishRun()
      continue
    }

    const lineTo = line.to < text.length ? line.to + 1 : line.to
    const overlapsChangedRange = rangesOverlap(
      line.from,
      lineTo,
      changedFrom,
      changedTo
    )

    if (!currentRun) {
      currentRun = {
        from: line.from,
        to: line.to,
        indent: getLineIndent(line.text),
        overlapsChangedRange,
      }
      continue
    }

    currentRun.to = line.to
    currentRun.overlapsChangedRange =
      currentRun.overlapsChangedRange || overlapsChangedRange
  }

  finishRun()
  return runs
}

function buildParagraphMarkerChanges(
  text: string,
  changedFrom: number,
  changedTo: number
) {
  const runs = findUnmarkedParagraphRuns(text, changedFrom, changedTo)
  return runs.map(run => {
    const sourceId = createComposerBlockIdPlaceholder()
    const source = text.slice(run.from, run.to)
    const startLine = `${run.indent}${formatContentStartMarker(sourceId)}`
    const endLine = `${run.indent}${formatContentEndMarker(sourceId)}`
    return {
      sourceId,
      from: run.from,
      to: run.to,
      insert: `${startLine}\n${source}\n${endLine}`,
    }
  })
}

function applyChanges(text: string, changes: NormalizationChange[]) {
  return [...changes]
    .sort((left, right) => right.from - left.from)
    .reduce(
      (nextText, change) =>
        `${nextText.slice(0, change.from)}${change.insert}${nextText.slice(
          change.to
        )}`,
      text
    )
}

export async function normalizeWriterInsertedParagraphs(
  operation: AgentOperation,
  context: NormalizeWriterParagraphContext
) {
  if (
    operation.type !== 'patch-doc' ||
    !operation.path ||
    operation.insert === ''
  ) {
    return []
  }
  if (!operation.origin) {
    throw fatalAgentError(
      ERROR_TYPE.AGENT_STATE_CONFLICT,
      'Agent paragraph normalization requires a turn origin.'
    )
  }

  const access = await context.ensureSourceDocumentAccess(
    operation.docId,
    operation.path
  )
  const { text, version } = access.getLatestSnapshot()
  const changedFrom = operation.from
  const changedTo = Math.max(
    operation.to,
    operation.from + operation.insert.length
  )
  const changes = buildParagraphMarkerChanges(text, changedFrom, changedTo)

  if (changes.length === 0) {
    return []
  }

  const nextText = applyChanges(text, changes)
  const op = buildReplaceOp(text, nextText)
  if (op.length === 0) {
    return []
  }

  const result = await postJSON<ComposerSourceOpsResult>(
    `/project/${context.projectId}/composer/source-ops`,
    {
      body: {
        moveId: `agent-writer-paragraph-normalization:${operation.id}:${Date.now()}`,
        origin: operation.origin,
        ops: [{ docId: operation.docId, version, op }],
      },
    }
  )

  clearProjectSourceDocumentCache(context.projectId, operation.docId)
  await context.refreshCurrentDocument(operation.docId, changedFrom)
  await context.refreshComposerDocument()
  return changes
    .map(change => result.allocatedIds[change.sourceId])
    .filter((blockId): blockId is string => Boolean(blockId))
    .map(blockId => ({ blockId }))
}
