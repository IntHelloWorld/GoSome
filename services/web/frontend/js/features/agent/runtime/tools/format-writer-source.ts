import { postJSON } from '@/infrastructure/fetch-json'
import { buildReplaceOp } from '@/features/composer/utils/composer-source-edits'
import {
  clearProjectSourceDocumentCache,
  fetchProjectSourceDocuments,
  buildProjectExtractions,
  getIncludeMarkerCandidates,
} from '@/features/block-structure/project'
import { getMarkerNormalizationChanges } from '@/features/block-structure/markers/normalization'
import {
  buildListEnvironmentBlankLineChanges,
  findCompleteUncommentedLatexEnvironments,
} from '@/features/block-structure/latex'
import {
  applyTextChanges,
  mapRangeThroughSourceChanges,
  rangeContainsPosition,
  type SourceTextChange,
} from '@/features/block-structure/source'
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

const VERBATIM_LIKE_ENVIRONMENT_PATTERN =
  '(?:verbatim\\*?|lstlisting|minted|Verbatim|BVerbatim|LVerbatim)'

function buildExcessBlankLineChanges(text: string) {
  const protectedRanges = findCompleteUncommentedLatexEnvironments(
    text,
    VERBATIM_LIKE_ENVIRONMENT_PATTERN
  )
  const changes: SourceTextChange[] = []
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
  const markerFormattedText = applyTextChanges(text, markerChanges)
  const markerFormattedChangedRange = mapRangeThroughSourceChanges(
    { from: changedFrom, to: changedTo },
    markerChanges
  )
  const listBlankLineChanges = buildListEnvironmentBlankLineChanges(
    markerFormattedText,
    {
      changedRange: markerFormattedChangedRange,
      protectedRanges: findCompleteUncommentedLatexEnvironments(
        markerFormattedText,
        VERBATIM_LIKE_ENVIRONMENT_PATTERN
      ),
    }
  )
  const listFormattedText = applyTextChanges(
    markerFormattedText,
    listBlankLineChanges
  )
  const blankLineChanges = buildExcessBlankLineChanges(listFormattedText)
  const nextText = applyTextChanges(listFormattedText, blankLineChanges)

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
