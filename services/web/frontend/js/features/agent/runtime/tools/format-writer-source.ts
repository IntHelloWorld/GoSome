import { postJSON } from '@/infrastructure/fetch-json'
import { buildReplaceOp } from '@/features/composer/utils/composer-source-edits'
import {
  clearProjectSourceDocumentCache,
  fetchProjectSourceDocuments,
} from '@/features/block-structure/utils/project-source-documents'
import {
  buildProjectExtractions,
  getIncludeMarkerCandidates,
} from '@/features/block-structure/utils/project-structure-extraction'
import { getMarkerNormalizationChanges } from '@/features/block-structure/utils/marker-normalization-visitor'
import { findCompleteUncommentedLatexEnvironments } from '@/features/block-structure/utils/latex-comments'
import type { AgentOperation } from '../../types/agent'
import { ERROR_TYPE, fatalAgentError } from '../agent-errors'

interface ComposerSourceOpsResult {
  ok: true
  changedDocIds: string[]
  versions: Record<string, number>
  allocatedIds: Record<string, string>
}

interface WriterSourceFormatterContext {
  projectId: string
  refreshCurrentDocument: (docId: string, offset: number) => Promise<void>
  refreshComposerDocument: () => Promise<void>
}

type WriterSourceFormatterChange = {
  from: number
  to?: number
  insert: string
}

const VERBATIM_LIKE_ENVIRONMENT_PATTERN =
  '(?:verbatim\\*?|lstlisting|minted|Verbatim|BVerbatim|LVerbatim)'

function applyChanges(text: string, changes: WriterSourceFormatterChange[]) {
  return [...changes]
    .sort((left, right) => right.from - left.from)
    .reduce(
      (nextText, change) =>
        `${nextText.slice(0, change.from)}${change.insert}${nextText.slice(
          change.to ?? change.from
        )}`,
      text
    )
}

function rangeContainsPosition(
  ranges: Array<{ from: number; to: number }>,
  position: number
) {
  return ranges.some(range => range.from <= position && position < range.to)
}

function buildExcessBlankLineChanges(text: string) {
  const protectedRanges = findCompleteUncommentedLatexEnvironments(
    text,
    VERBATIM_LIKE_ENVIRONMENT_PATTERN
  )
  const changes: WriterSourceFormatterChange[] = []
  const blankRunPattern = /\n[ \t]*(?:\n[ \t]*){2,}/g
  let match: RegExpExecArray | null

  while ((match = blankRunPattern.exec(text))) {
    const from = match.index
    if (rangeContainsPosition(protectedRanges, from)) {
      continue
    }

    changes.push({
      from,
      to: from + match[0].length,
      insert: '\n\n',
    })
  }

  return changes
}

export async function formatWriterSourceAfterPatch(
  operation: AgentOperation,
  context: WriterSourceFormatterContext
) {
  if (
    operation.type !== 'patch-doc' ||
    !operation.path
  ) {
    return []
  }
  if (!operation.origin) {
    throw fatalAgentError(
      ERROR_TYPE.AGENT_STATE_CONFLICT,
      'Agent source formatting requires a turn origin.'
    )
  }

  const docs = await fetchProjectSourceDocuments(context.projectId, {
    fresh: true,
  })
  const extractions = buildProjectExtractions(docs)
  const doc = docs.find(candidate => candidate.docId === operation.docId)
  const extraction = extractions.find(
    candidate => candidate.docId === operation.docId
  )
  if (!doc || !extraction || doc.version === undefined) {
    throw fatalAgentError(
      ERROR_TYPE.AGENT_STATE_CONFLICT,
      'Agent source formatting requires the patched source document.'
    )
  }

  const text = doc.content
  const changedFrom = operation.from
  const changedTo = Math.max(
    operation.to,
    operation.from + operation.insert.length
  )
  const markerChanges = getMarkerNormalizationChanges({
    text,
    tree: doc.tree,
    sections: extraction.sections,
    hostPath: doc.path,
    includeCandidates: getIncludeMarkerCandidates(extractions, doc.docId),
    normalizeParagraphs: true,
    paragraphScanRanges: doc.paragraphScanRanges ?? [],
    paragraphChangedRange: { from: changedFrom, to: changedTo },
    normalizeBlockEnvironments: ['figure', 'table'],
    normalizeSections: true,
    normalizeIncludes: true,
  })
  const markerFormattedText = applyChanges(text, markerChanges)
  const blankLineChanges = buildExcessBlankLineChanges(markerFormattedText)
  const nextText = applyChanges(markerFormattedText, blankLineChanges)

  if (nextText === text) {
    return []
  }

  const op = buildReplaceOp(text, nextText)
  if (op.length === 0) {
    return []
  }

  const formatterOrigin = {
    ...operation.origin,
    phase: 'formatter' as const,
  }
  const result = await postJSON<ComposerSourceOpsResult>(
    `/project/${context.projectId}/composer/source-ops`,
    {
      body: {
        moveId: `agent-writer-source-format:${operation.id}:${Date.now()}`,
        origin: formatterOrigin,
        ops: [{ docId: operation.docId, version: doc.version, op }],
      },
    }
  )

  clearProjectSourceDocumentCache(context.projectId, operation.docId)
  await context.refreshCurrentDocument(operation.docId, changedFrom)
  await context.refreshComposerDocument()
  return Object.values(result.allocatedIds)
    .filter((blockId): blockId is string => Boolean(blockId))
    .map(blockId => ({ blockId }))
}
