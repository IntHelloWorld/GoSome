import { postJSON } from '@/infrastructure/fetch-json'
import type { AnyOperation } from '../../../../../types/change'
import type { DocExtraction } from '../types/document-extraction'
import {
  getIncludeMarkerCandidates,
  type ProjectSourceDocument,
} from './project-structure-extraction'
import { collectComposerShortIds } from './composer-block-id-pool'
import {
  parseBlockEnvironmentEndMarker,
  parseBlockEnvironmentStartMarker,
  parseContentEndMarker,
  parseContentStartMarker,
  parseIncludeMarker,
  parseSectionMarker,
  scanLines,
} from './composer-marker-lines'
import { clearProjectSourceDocumentCache } from './project-source-documents'
import { getMarkerNormalizationChanges } from './marker-normalization-visitor'

interface SourceOp {
  docId: string
  version: number
  op: AnyOperation[]
}

const normalizedDocumentHashes = new Map<string, string>()
const projectNormalizationRequests = new Map<string, Promise<boolean>>()
const MAX_SOURCE_OPS_PER_REQUEST = 1

function hashText(text: string) {
  let hash = 0
  for (let i = 0; i < text.length; i++) {
    const char = text.charCodeAt(i)
    hash = (hash << 5) - hash + char
    hash = hash & hash
  }
  return hash.toString(16)
}

function getDocNormalizationCacheKey(projectId: string, docId: string) {
  return `${projectId}:${docId}`
}

function collectMarkerIds(extraction: DocExtraction) {
  return collectComposerShortIds([
    ...(extraction.sections ?? []).map(section => section.id),
    ...(extraction.includedFiles ?? []).map(includedFile => includedFile.markerId),
    ...(extraction.paragraphs ?? []).map(paragraph => paragraph.id),
  ])
}

function collectMarkerIdsFromText(text: string) {
  return collectComposerShortIds(
    scanLines(text).flatMap(line => [
      parseContentStartMarker(line.text)?.id,
      parseContentEndMarker(line.text)?.id,
      parseBlockEnvironmentStartMarker(line.text)?.id,
      parseBlockEnvironmentEndMarker(line.text)?.id,
      parseSectionMarker(line.text)?.id,
      parseIncludeMarker(line.text)?.id,
    ])
  )
}

function applyChanges(
  text: string,
  changes: Array<{ from: number; to?: number; insert: string }>
) {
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

function buildMinimalReplaceOp(oldText: string, nextText: string): AnyOperation[] {
  if (oldText === nextText) {
    return []
  }

  let prefixLength = 0
  const maxPrefixLength = Math.min(oldText.length, nextText.length)
  while (
    prefixLength < maxPrefixLength &&
    oldText[prefixLength] === nextText[prefixLength]
  ) {
    prefixLength += 1
  }

  let suffixLength = 0
  const maxSuffixLength = Math.min(
    oldText.length - prefixLength,
    nextText.length - prefixLength
  )
  while (
    suffixLength < maxSuffixLength &&
    oldText[oldText.length - suffixLength - 1] ===
      nextText[nextText.length - suffixLength - 1]
  ) {
    suffixLength += 1
  }

  const deletedText = oldText.slice(prefixLength, oldText.length - suffixLength)
  const insertedText = nextText.slice(
    prefixLength,
    nextText.length - suffixLength
  )
  const op: AnyOperation[] = []
  if (deletedText) {
    op.push({ p: prefixLength, d: deletedText })
  }
  if (insertedText) {
    op.push({ p: prefixLength, i: insertedText })
  }
  return op
}

function buildStructuralMarkerOps(
  docs: ProjectSourceDocument[],
  extractions: DocExtraction[]
) {
  const extractionsByDocId = new Map(
    extractions.map(extraction => [extraction.docId, extraction])
  )
  const markerIdsByDocId = new Map(
    extractions.map(extraction => [extraction.docId, collectMarkerIds(extraction)])
  )
  const processedIds = new Set<string>()
  const ops: SourceOp[] = []

  for (const doc of docs) {
    const extraction = extractionsByDocId.get(doc.docId)
    if (!extraction || doc.version === undefined) {
      continue
    }

    const reservedIds = new Set(processedIds)
    for (const [docId, ids] of markerIdsByDocId) {
      if (docId === doc.docId) {
        continue
      }

      ids.forEach(id => reservedIds.add(id))
    }

    const includeCandidates = getIncludeMarkerCandidates(extractions, doc.docId)
    const changes = getMarkerNormalizationChanges({
      text: doc.content,
      tree: doc.tree,
      sections: extraction.sections,
      hostPath: doc.path,
      includeCandidates,
      reservedIds: Array.from(reservedIds),
      normalizeParagraphs: true,
      normalizeBlockEnvironments: ['figure', 'table'],
      normalizeSections: true,
      normalizeIncludes: true,
    })
    const nextContent = applyChanges(doc.content, changes)
    const op = buildMinimalReplaceOp(doc.content, nextContent)

    if (op.length > 0) {
      ops.push({
        docId: doc.docId,
        version: doc.version,
        op,
      })
    }

    markerIdsByDocId.delete(doc.docId)
    collectMarkerIdsFromText(nextContent).forEach(id => processedIds.add(id))
  }

  return ops
}

async function postSourceOps(projectId: string, ops: SourceOp[]) {
  for (let index = 0; index < ops.length; index += MAX_SOURCE_OPS_PER_REQUEST) {
    const batch = ops.slice(index, index + MAX_SOURCE_OPS_PER_REQUEST)
    await postJSON<{ changedDocIds: string[] }>(
      `/project/${projectId}/composer/source-ops`,
      {
        body: {
          moveId: `project-structural-normalization:${Date.now()}:${index}`,
          ops: batch,
        },
      }
    )
  }
}

async function runProjectStructuralMarkerNormalization(
  projectId: string,
  docs: ProjectSourceDocument[],
  extractions: DocExtraction[]
) {
  const changedDocs = docs.filter(doc => {
    const cacheKey = getDocNormalizationCacheKey(projectId, doc.docId)
    return normalizedDocumentHashes.get(cacheKey) !== hashText(doc.content)
  })

  if (changedDocs.length === 0) {
    return false
  }

  const ops = buildStructuralMarkerOps(changedDocs, extractions)
  if (ops.length === 0) {
    for (const doc of changedDocs) {
      normalizedDocumentHashes.set(
        getDocNormalizationCacheKey(projectId, doc.docId),
        hashText(doc.content)
      )
    }
    return false
  }

  await postSourceOps(projectId, ops)
  for (const op of ops) {
    normalizedDocumentHashes.delete(
      getDocNormalizationCacheKey(projectId, op.docId)
    )
    clearProjectSourceDocumentCache(projectId, op.docId)
  }
  return true
}

export async function normalizeProjectStructuralMarkers(
  projectId: string,
  docs: ProjectSourceDocument[],
  extractions: DocExtraction[]
) {
  const existingRequest = projectNormalizationRequests.get(projectId)
  if (existingRequest) {
    return await existingRequest
  }

  const request = runProjectStructuralMarkerNormalization(
    projectId,
    docs,
    extractions
  )
  projectNormalizationRequests.set(projectId, request)

  try {
    return await request
  } finally {
    if (projectNormalizationRequests.get(projectId) === request) {
      projectNormalizationRequests.delete(projectId)
    }
  }
}
