import { FetchError, postJSON } from '@/infrastructure/fetch-json'
import type { AnyOperation } from '../../../../../types/change'
import type { DocExtraction } from '../types/document-extraction'
import {
  buildProjectExtractions,
  getIncludeMarkerCandidates,
  type ProjectSourceDocument,
} from './project-structure-extraction'
import {
  clearProjectSourceDocumentCache,
  fetchProjectSourceDocuments,
} from './project-source-documents'
import { getMarkerNormalizationChanges } from './marker-normalization-visitor'

interface SourceOp {
  docId: string
  version: number
  op: AnyOperation[]
}

const normalizedDocumentHashes = new Map<string, string>()
const projectNormalizationRequests = new Map<string, Promise<string[]>>()
const MAX_SOURCE_OPS_PER_REQUEST = 1
const MAX_MARKER_NORMALIZATION_ATTEMPTS = 2

interface StructuralMarkerNormalizationOptions {
  initializeParagraphs?: boolean
}

export interface ProjectStructuralMarkerNormalizationResult {
  docs: ProjectSourceDocument[]
  extractions: DocExtraction[]
  didNormalize: boolean
  changedDocIds: string[]
}

function isSourceOpConflict(error: unknown) {
  return error instanceof FetchError && error.response?.status === 409
}

function hashText(text: string) {
  let hash = 0
  for (let i = 0; i < text.length; i++) {
    const char = text.charCodeAt(i)
    hash = (hash << 5) - hash + char
    hash = hash & hash
  }
  return hash.toString(16)
}

function getDocNormalizationCacheKey(
  projectId: string,
  docId: string,
  options: StructuralMarkerNormalizationOptions
) {
  const mode = options.initializeParagraphs
    ? 'initialize-paragraphs'
    : 'markers-only'
  return `${projectId}:${docId}:${mode}`
}

function clearDocNormalizationCache(projectId: string, docId: string) {
  const keyPrefix = `${projectId}:${docId}:`
  for (const cacheKey of normalizedDocumentHashes.keys()) {
    if (cacheKey.startsWith(keyPrefix)) {
      normalizedDocumentHashes.delete(cacheKey)
    }
  }
}

function getDocNormalizationSignature(
  doc: ProjectSourceDocument,
  options: StructuralMarkerNormalizationOptions
) {
  const signatureParts = [hashText(doc.content)]

  if (options.initializeParagraphs) {
    signatureParts.push(
      (doc.paragraphScanRanges ?? [])
        .map(range => `${range.from}-${range.to}`)
        .join(',')
    )
  }

  return signatureParts.join(':')
}

function getProjectNormalizationRequestKey(
  projectId: string,
  options: StructuralMarkerNormalizationOptions
) {
  return `${projectId}:${options.initializeParagraphs ? 'initialize-paragraphs' : 'markers-only'}`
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
  extractions: DocExtraction[],
  options: StructuralMarkerNormalizationOptions = {}
) {
  const extractionsByDocId = new Map(
    extractions.map(extraction => [extraction.docId, extraction])
  )
  const ops: SourceOp[] = []

  for (const doc of docs) {
    const extraction = extractionsByDocId.get(doc.docId)
    if (!extraction || doc.version === undefined) {
      continue
    }

    const includeCandidates = getIncludeMarkerCandidates(extractions, doc.docId)
    const changes = getMarkerNormalizationChanges({
      text: doc.content,
      tree: doc.tree,
      sections: extraction.sections,
      hostPath: doc.path,
      includeCandidates,
      normalizeParagraphs: true,
      paragraphScanRanges: options.initializeParagraphs
        ? (doc.paragraphScanRanges ?? [])
        : [],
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
  }

  return ops
}

async function postSourceOps(projectId: string, ops: SourceOp[]) {
  const changedDocIds = new Set<string>()

  for (let index = 0; index < ops.length; index += MAX_SOURCE_OPS_PER_REQUEST) {
    const batch = ops.slice(index, index + MAX_SOURCE_OPS_PER_REQUEST)
    const result = await postJSON<{ changedDocIds: string[] }>(
      `/project/${projectId}/composer/source-ops`,
      {
        body: {
          moveId: `project-structural-normalization:${Date.now()}:${index}`,
          ops: batch,
        },
      }
    )
    result.changedDocIds.forEach(docId => changedDocIds.add(docId))
  }

  return [...changedDocIds]
}

async function runProjectStructuralMarkerNormalization(
  projectId: string,
  docs: ProjectSourceDocument[],
  extractions: DocExtraction[],
  options: StructuralMarkerNormalizationOptions = {}
) {
  const changedDocs = docs.filter(doc => {
    const cacheKey = getDocNormalizationCacheKey(
      projectId,
      doc.docId,
      options
    )
    return (
      normalizedDocumentHashes.get(cacheKey) !==
      getDocNormalizationSignature(doc, options)
    )
  })

  if (changedDocs.length === 0) {
    return []
  }

  const ops = buildStructuralMarkerOps(changedDocs, extractions, options)
  if (ops.length === 0) {
    for (const doc of changedDocs) {
      normalizedDocumentHashes.set(
        getDocNormalizationCacheKey(projectId, doc.docId, options),
        getDocNormalizationSignature(doc, options)
      )
    }
    return []
  }

  const changedDocIds = await postSourceOps(projectId, ops)
  for (const docId of changedDocIds) {
    clearDocNormalizationCache(projectId, docId)
    clearProjectSourceDocumentCache(projectId, docId)
  }
  return changedDocIds
}

export async function normalizeProjectStructuralMarkers(
  projectId: string,
  docs: ProjectSourceDocument[],
  extractions: DocExtraction[],
  options: StructuralMarkerNormalizationOptions = {}
) {
  const requestKey = getProjectNormalizationRequestKey(projectId, options)
  const existingRequest = projectNormalizationRequests.get(requestKey)
  if (existingRequest) {
    return await existingRequest
  }

  const request = runProjectStructuralMarkerNormalization(
    projectId,
    docs,
    extractions,
    options
  )
  projectNormalizationRequests.set(requestKey, request)

  try {
    return await request
  } finally {
    if (projectNormalizationRequests.get(requestKey) === request) {
      projectNormalizationRequests.delete(requestKey)
    }
  }
}

export async function normalizeProjectStructuralMarkersWithRetry(
  projectId: string,
  docs: ProjectSourceDocument[],
  extractions: DocExtraction[],
  options: StructuralMarkerNormalizationOptions = {}
): Promise<ProjectStructuralMarkerNormalizationResult> {
  let currentDocs = docs
  let currentExtractions = extractions
  const changedDocIds = new Set<string>()

  for (
    let attempt = 1;
    attempt <= MAX_MARKER_NORMALIZATION_ATTEMPTS;
    attempt++
  ) {
    try {
      const attemptChangedDocIds = await normalizeProjectStructuralMarkers(
        projectId,
        currentDocs,
        currentExtractions,
        options
      )
      attemptChangedDocIds.forEach(docId => changedDocIds.add(docId))
      return {
        docs: currentDocs,
        extractions: currentExtractions,
        didNormalize: changedDocIds.size > 0,
        changedDocIds: [...changedDocIds],
      }
    } catch (error) {
      if (
        !isSourceOpConflict(error) ||
        attempt === MAX_MARKER_NORMALIZATION_ATTEMPTS
      ) {
        throw error
      }

      currentDocs = await fetchProjectSourceDocuments(projectId, {
        fresh: true,
      })
      currentExtractions = buildProjectExtractions(currentDocs)
    }
  }

  return {
    docs: currentDocs,
    extractions: currentExtractions,
    didNormalize: changedDocIds.size > 0,
    changedDocIds: [...changedDocIds],
  }
}

export async function normalizeFreshProjectStructuralMarkers(projectId: string) {
  const docs = await fetchProjectSourceDocuments(projectId, { fresh: true })
  const extractions = buildProjectExtractions(docs)
  return await normalizeProjectStructuralMarkersWithRetry(
    projectId,
    docs,
    extractions,
    { initializeParagraphs: true }
  )
}
