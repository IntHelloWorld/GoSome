import { getJSON } from '@/infrastructure/fetch-json'
import {
  clearProjectStructureExtractionCache,
  type ProjectSourceDocument,
} from './project-structure-extraction'
import { extractIncludedFileReferences } from './include-markers'
import { parseLatex } from './latex-structure-extraction'
import {
  getLatexDocumentBodyRanges,
  type TextRange,
} from './latex-paragraph-runs'

export interface ProjectSourceDocumentMetadata {
  docId: string
  name: string
  path: string
}

interface ProjectSourceDocumentsResponse {
  rootDocId: string | null
  rootDocPath: string | null
  docs: ProjectSourceDocumentMetadata[]
}

type FetchedProjectSourceDocument = ProjectSourceDocumentMetadata & {
  content: string
  version?: number
}

interface ProjectSourceDocumentResponse {
  doc: FetchedProjectSourceDocument
}

interface CachedSourceDocument {
  doc: FetchedProjectSourceDocument
}

const sourceDocumentCache = new Map<string, Map<string, CachedSourceDocument>>()
const sourceDocumentRequests = new Map<
  string,
  Promise<FetchedProjectSourceDocument>
>()
const sourceDocumentVersions = new Map<string, number>()
const MAX_SOURCE_DOCUMENT_PREFETCHES = 4

function rangeContainsPosition(ranges: TextRange[], position: number) {
  return ranges.some(range => range.from <= position && position < range.to)
}

function getSourceDocumentVersion(projectId: string, docId: string) {
  return sourceDocumentVersions.get(`${projectId}:${docId}`) ?? 0
}

function invalidateSourceDocumentVersion(projectId: string, docId: string) {
  const key = `${projectId}:${docId}`
  const nextVersion = (sourceDocumentVersions.get(key) ?? 0) + 1
  sourceDocumentVersions.set(key, nextVersion)
}

function getProjectSourceDocumentCache(projectId: string) {
  let cache = sourceDocumentCache.get(projectId)
  if (!cache) {
    cache = new Map()
    sourceDocumentCache.set(projectId, cache)
  }
  return cache
}

async function fetchSourceDocument(projectId: string, docId: string) {
  const cache = getProjectSourceDocumentCache(projectId)
  const cached = cache.get(docId)
  if (cached) {
    return cached.doc
  }

  const requestKey = `${projectId}:${docId}`
  const existingRequest = sourceDocumentRequests.get(requestKey)
  if (existingRequest) {
    return existingRequest
  }

  const requestVersion = getSourceDocumentVersion(projectId, docId)
  const request = getJSON<ProjectSourceDocumentResponse>(
    `/project/${projectId}/source-documents/${encodeURIComponent(docId)}`
  ).then(response => {
    const { doc } = response
    const currentVersion = getSourceDocumentVersion(projectId, docId)
    if (currentVersion === requestVersion) {
      cache.set(docId, { doc })
    }
    return doc
  })

  sourceDocumentRequests.set(requestKey, request)
  try {
    return await request
  } finally {
    if (sourceDocumentRequests.get(requestKey) === request) {
      sourceDocumentRequests.delete(requestKey)
    }
  }
}

export async function fetchProjectSourceDocumentFresh(
  projectId: string,
  docId: string
) {
  invalidateSourceDocumentVersion(projectId, docId)
  getProjectSourceDocumentCache(projectId).delete(docId)
  sourceDocumentRequests.delete(`${projectId}:${docId}`)
  clearProjectStructureExtractionCache(docId)

  const response = await getJSON<ProjectSourceDocumentResponse>(
    `/project/${projectId}/source-documents/${encodeURIComponent(docId)}`
  )
  return response.doc
}

async function prefetchSourceDocuments(
  projectId: string,
  docs: ProjectSourceDocumentMetadata[]
) {
  for (
    let index = 0;
    index < docs.length;
    index += MAX_SOURCE_DOCUMENT_PREFETCHES
  ) {
    const batch = docs.slice(index, index + MAX_SOURCE_DOCUMENT_PREFETCHES)
    await Promise.all(
      batch.map(doc => fetchSourceDocument(projectId, doc.docId))
    )
  }
}

export function clearProjectSourceDocumentCache(
  projectId?: string,
  docId?: string
) {
  if (projectId) {
    if (docId) {
      invalidateSourceDocumentVersion(projectId, docId)
      sourceDocumentCache.get(projectId)?.delete(docId)
      sourceDocumentRequests.delete(`${projectId}:${docId}`)
      clearProjectStructureExtractionCache(docId)
      return
    }
    sourceDocumentCache.delete(projectId)
    clearProjectStructureExtractionCache()
    for (const requestKey of sourceDocumentRequests.keys()) {
      if (requestKey.startsWith(`${projectId}:`)) {
        invalidateSourceDocumentVersion(
          projectId,
          requestKey.slice(projectId.length + 1)
        )
      }
    }
    for (const docKey of sourceDocumentVersions.keys()) {
      if (docKey.startsWith(`${projectId}:`)) {
        sourceDocumentVersions.set(
          docKey,
          (sourceDocumentVersions.get(docKey) ?? 0) + 1
        )
      }
    }
    for (const key of sourceDocumentRequests.keys()) {
      if (key.startsWith(`${projectId}:`)) {
        sourceDocumentRequests.delete(key)
      }
    }
    return
  }

  sourceDocumentCache.clear()
  clearProjectStructureExtractionCache()
  for (const requestKey of sourceDocumentRequests.keys()) {
    const separatorIndex = requestKey.indexOf(':')
    if (separatorIndex !== -1) {
      invalidateSourceDocumentVersion(
        requestKey.slice(0, separatorIndex),
        requestKey.slice(separatorIndex + 1)
      )
    }
  }
  sourceDocumentRequests.clear()
  for (const docKey of sourceDocumentVersions.keys()) {
    sourceDocumentVersions.set(
      docKey,
      (sourceDocumentVersions.get(docKey) ?? 0) + 1
    )
  }
}

export async function fetchProjectSourceDocuments(
  projectId: string,
  options: { fresh?: boolean } = {}
) {
  if (options.fresh) {
    clearProjectSourceDocumentCache(projectId)
  }

  const index = await getJSON<ProjectSourceDocumentsResponse>(
    `/project/${projectId}/source-documents`
  )
  const docsById = new Map(index.docs.map(doc => [doc.docId, doc] as const))
  const rootDoc =
    (index.rootDocId ? docsById.get(index.rootDocId) : null) ??
    (index.rootDocPath
      ? index.docs.find(doc => doc.path === index.rootDocPath)
      : null) ??
    index.docs.find(doc => doc.path.endsWith('.tex')) ??
    index.docs[0] ??
    null
  const orderedDocs: ProjectSourceDocument[] = []
  const visitedDocIds = new Set<string>()

  async function visit(
    docMetadata: ProjectSourceDocumentMetadata,
    inclusion?: {
      parentDocId: string
      from: number
      to: number
      isFromDocumentBody: boolean
    }
  ) {
    if (visitedDocIds.has(docMetadata.docId)) {
      return
    }

    visitedDocIds.add(docMetadata.docId)
    const doc = await fetchSourceDocument(projectId, docMetadata.docId)
    const tree = parseLatex(doc.content)
    const isRootDocument = doc.docId === rootDoc?.docId
    const documentBodyRanges = isRootDocument
      ? getLatexDocumentBodyRanges(doc.content, tree)
      : []
    const paragraphScanRanges = isRootDocument
      ? documentBodyRanges
      : inclusion?.isFromDocumentBody
        ? [{ from: 0, to: doc.content.length }]
        : []
    orderedDocs.push({
      docId: doc.docId,
      name: doc.name,
      path: doc.path,
      content: doc.content,
      version: doc.version,
      tree,
      isRootDocument,
      isIncludedFromDocumentBody: inclusion?.isFromDocumentBody ?? false,
      paragraphScanRanges,
      includedByDocId: inclusion?.parentDocId ?? null,
      includeCommandFrom: inclusion?.from,
      includeCommandTo: inclusion?.to,
    })

    const includes = extractIncludedFileReferences(
      doc.content,
      doc.path,
      index.docs,
      tree
    )
    const includedDocs = includes
      .map(include => docsById.get(include.docId) ?? null)
      .filter(
        (doc): doc is ProjectSourceDocumentMetadata =>
          Boolean(doc) && !visitedDocIds.has(doc.docId)
      )

    await prefetchSourceDocuments(projectId, includedDocs)

    for (const include of includes) {
      const includedDoc = docsById.get(include.docId)
      if (!includedDoc) {
        continue
      }
      await visit(includedDoc, {
        parentDocId: doc.docId,
        from: include.from,
        to: include.to,
        isFromDocumentBody: rangeContainsPosition(
          paragraphScanRanges,
          include.commandFrom
        ),
      })
    }
  }

  if (rootDoc) {
    await visit(rootDoc)
  }

  for (const docMetadata of index.docs) {
    if (!docMetadata.path.endsWith('.tex')) {
      continue
    }

    await visit(docMetadata)
  }

  return orderedDocs
}
