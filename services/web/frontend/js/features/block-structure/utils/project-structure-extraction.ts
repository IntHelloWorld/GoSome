import type {
  DocExtraction,
  IncludedFileInfo,
} from '../types/document-extraction'
import {
  createLatexStructureExtractors,
  extractLatexStructure,
} from './latex-structure-extraction'
import {
  createIncludeStructureExtractor,
  type IncludeExtractorCandidate,
} from './include-markers'
import type { Tree } from '@lezer/common'

export interface ProjectSourceDocument {
  docId: string
  name: string
  path: string
  content: string
  version?: number
  tree: Tree
  includedByDocId?: string | null
  includeCommandFrom?: number
  includeCommandTo?: number
}

interface CachedDocStructure {
  contentHash: string
  sections: DocExtraction['sections']
  paragraphs: DocExtraction['paragraphs']
}

const docStructureCache = new Map<string, CachedDocStructure>()

function hashText(text: string) {
  let hash = 0
  for (let i = 0; i < text.length; i++) {
    const char = text.charCodeAt(i)
    hash = ((hash << 5) - hash) + char
    hash = hash & hash
  }
  return hash.toString(16)
}

export function extractSourceDocumentStructure(
  doc: ProjectSourceDocument,
  options: {
    includeCandidates?: IncludeExtractorCandidate[]
  } = {}
): DocExtraction {
  const text = doc.content || ''
  const contentHash = hashText(text)
  const cached = docStructureCache.get(doc.docId)
  let sections = cached?.sections
  let paragraphs = cached?.paragraphs
  const includeExtractor = options.includeCandidates
    ? createIncludeStructureExtractor({
        hostPath: doc.path,
        candidates: options.includeCandidates,
      })
    : null

  if (!cached || cached.contentHash !== contentHash) {
    const extraction = extractLatexStructure({
      text,
      docId: doc.docId,
      tree: doc.tree,
      extractors: includeExtractor
        ? createLatexStructureExtractors([includeExtractor])
        : createLatexStructureExtractors(),
    })
    sections = extraction.sections
    paragraphs = extraction.paragraphs
    docStructureCache.set(doc.docId, {
      contentHash,
      sections,
      paragraphs,
    })

    return {
      docId: doc.docId,
      name: doc.name,
      path: doc.path,
      includedByDocId: doc.includedByDocId,
      includeCommandFrom: doc.includeCommandFrom,
      includeCommandTo: doc.includeCommandTo,
      sections,
      paragraphs,
      includedFiles: extraction.includedFiles,
    }
  }

  const includeExtraction = includeExtractor
    ? extractLatexStructure({
        text,
        docId: doc.docId,
        tree: doc.tree,
        extractors: [includeExtractor],
        initialState: {
          sections,
          paragraphs,
        },
      })
    : null

  return {
    docId: doc.docId,
    name: doc.name,
    path: doc.path,
    includedByDocId: doc.includedByDocId,
    includeCommandFrom: doc.includeCommandFrom,
    includeCommandTo: doc.includeCommandTo,
    sections: sections ?? [],
    paragraphs: paragraphs ?? [],
    includedFiles: includeExtraction?.includedFiles ?? [],
  }
}

export function clearProjectStructureExtractionCache(docId?: string) {
  if (docId) {
    docStructureCache.delete(docId)
    return
  }

  docStructureCache.clear()
}

export function getIncludeMarkerCandidates(
  extractions: Array<Pick<DocExtraction, 'docId' | 'path' | 'includeMarkerId'>>,
  hostDocId: string
) {
  return extractions
    .filter(extraction => extraction.docId !== hostDocId)
    .map(extraction => ({
      docId: extraction.docId,
      path: extraction.path,
      includeMarkerId: extraction.includeMarkerId,
    }))
}

function groupIncludedFilesByHostDocId(extractions: DocExtraction[]) {
  const includedFilesByHostDocId = new Map<
    string,
    Array<{
      docId: string
      markerId: string
      from: number
      to?: number
    }>
  >()

  for (const extraction of extractions) {
    if (!extraction.includedByDocId || !extraction.includeMarkerId) {
      continue
    }

    const includedFiles =
      includedFilesByHostDocId.get(extraction.includedByDocId) ?? []
    includedFiles.push({
      docId: extraction.docId,
      markerId: extraction.includeMarkerId,
      from: extraction.includeCommandFrom ?? Number.MAX_SAFE_INTEGER,
      to: extraction.includeCommandTo,
    })
    includedFilesByHostDocId.set(extraction.includedByDocId, includedFiles)
  }

  return includedFilesByHostDocId
}

export function attachIncludeMetadata(extractions: DocExtraction[]) {
  const includeMetadataByHostDocId = new Map<string, IncludedFileInfo[]>()
  const includedFilesByHostDocId = groupIncludedFilesByHostDocId(extractions)

  for (const extraction of extractions) {
    if (extraction.includedFiles?.length) {
      includeMetadataByHostDocId.set(extraction.docId, extraction.includedFiles)
    }
  }

  const matchedIncludedDocIds = new Set(
    Array.from(includeMetadataByHostDocId.values())
      .flat()
      .map(match => match.docId)
  )

  return extractions.map(extraction => {
    const matchedIncludedFiles =
      includeMetadataByHostDocId.get(extraction.docId) ?? []
    const staleIncludedFiles = (
      includedFilesByHostDocId.get(extraction.docId) ?? []
    ).filter(includedFile => !matchedIncludedDocIds.has(includedFile.docId))
    const hostIncludedFiles = [...matchedIncludedFiles, ...staleIncludedFiles]
    let matchedIncludeOnHost: IncludedFileInfo | null = null
    let matchedIncludeHostDocId: string | null = null

    for (const [hostDocId, matches] of includeMetadataByHostDocId) {
      const match = matches.find(match => match.docId === extraction.docId)
      if (match) {
        matchedIncludeOnHost = match
        matchedIncludeHostDocId = hostDocId
        break
      }
    }

    const includeMarkerId =
      matchedIncludeOnHost?.markerId ?? extraction.includeMarkerId ?? null

    return {
      ...extraction,
      includedByDocId: matchedIncludeHostDocId ?? extraction.includedByDocId,
      includeMarkerId,
      includedFiles: hostIncludedFiles.map(match => ({
        docId: match.docId,
        markerId: match.markerId,
        from: match.from,
        to: match.to,
      })),
    }
  })
}

export function buildProjectExtractions(docs: ProjectSourceDocument[]) {
  const rawExtractions = docs.map(doc =>
    extractSourceDocumentStructure(doc, {
      includeCandidates: getIncludeMarkerCandidates(docs, doc.docId),
    })
  )

  return attachIncludeMetadata(rawExtractions)
}
