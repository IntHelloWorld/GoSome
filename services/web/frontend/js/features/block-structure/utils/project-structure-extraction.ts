import type { DocExtraction } from '../types/document-extraction'
import {
  extractParagraphsFromMarkers,
  extractSectionsFromTree,
  parseLatex,
} from './latex-structure-extraction'
import { extractIncludedFileMarkers } from './include-markers'

export interface ProjectStructureDoc {
  docId: string
  name: string
  path: string
  content: string
  includedByDocId?: string | null
  includeCommandFrom?: number
  includeCommandTo?: number
}

export function extractDocStructure(doc: ProjectStructureDoc): DocExtraction {
  const text = doc.content || ''
  const tree = parseLatex(text)
  const sections = extractSectionsFromTree(text, tree)
  const paragraphs = extractParagraphsFromMarkers(
    text,
    tree,
    sections,
    doc.docId
  )

  return {
    docId: doc.docId,
    name: doc.name,
    path: doc.path,
    includedByDocId: doc.includedByDocId,
    includeCommandFrom: doc.includeCommandFrom,
    includeCommandTo: doc.includeCommandTo,
    sections,
    paragraphs,
  }
}

export function getIncludeMarkerCandidates(
  extractions: DocExtraction[],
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
    }>
  >()

  for (const extraction of extractions) {
    if (!extraction.includedByDocId) {
      continue
    }

    const includedFiles =
      includedFilesByHostDocId.get(extraction.includedByDocId) ?? []
    includedFiles.push({
      docId: extraction.docId,
      markerId: extraction.includeMarkerId ?? extraction.docId,
      from: extraction.includeCommandFrom ?? Number.MAX_SAFE_INTEGER,
    })
    includedFilesByHostDocId.set(extraction.includedByDocId, includedFiles)
  }

  return includedFilesByHostDocId
}

export function attachIncludeMetadata(
  extractions: DocExtraction[],
  docContentsById: Map<string, string>
) {
  const includeMetadataByHostDocId = new Map<
    string,
    ReturnType<typeof extractIncludedFileMarkers>
  >()
  const includedDocCandidatesByHostDocId = new Map<
    string,
    Array<{
      docId: string
      path: string
      includeMarkerId?: string | null
    }>
  >()
  const includedFilesByHostDocId = groupIncludedFilesByHostDocId(extractions)

  for (const extraction of extractions) {
    if (!extraction.includedByDocId) {
      continue
    }

    const candidates =
      includedDocCandidatesByHostDocId.get(extraction.includedByDocId) ?? []
    candidates.push({
      docId: extraction.docId,
      path: extraction.path,
      includeMarkerId: extraction.includeMarkerId,
    })
    includedDocCandidatesByHostDocId.set(extraction.includedByDocId, candidates)
  }

  for (const extraction of extractions) {
    const includedDocCandidates =
      includedDocCandidatesByHostDocId.get(extraction.docId) ?? []

    if (includedDocCandidates.length === 0) {
      continue
    }

    const matches = extractIncludedFileMarkers(
      docContentsById.get(extraction.docId) ?? '',
      extraction.path,
      includedDocCandidates
    )

    if (matches.length > 0) {
      includeMetadataByHostDocId.set(extraction.docId, matches)
    }
  }

  return extractions.map(extraction => {
    const hostIncludedFiles = (
      includedFilesByHostDocId.get(extraction.docId) ?? []
    ).map(includedFile => {
      const matchedIncludedFile = (
        includeMetadataByHostDocId.get(extraction.docId) ?? []
      ).find(match => match.docId === includedFile.docId)

      return {
        docId: includedFile.docId,
        markerId: matchedIncludedFile?.markerId ?? includedFile.markerId,
        from: matchedIncludedFile?.from ?? includedFile.from,
      }
    })
    const matchedIncludeOnHost = extraction.includedByDocId
      ? (
          includeMetadataByHostDocId.get(extraction.includedByDocId) ?? []
        ).find(match => match.docId === extraction.docId)
      : null
    const includeMarkerId =
      matchedIncludeOnHost?.markerId ?? extraction.includeMarkerId ?? null

    return {
      ...extraction,
      includeMarkerId,
      includedFiles: hostIncludedFiles.map(match => ({
        docId: match.docId,
        markerId: match.markerId,
        from: match.from,
      })),
    }
  })
}

export function buildProjectExtractions(docs: ProjectStructureDoc[]) {
  const docContentsById = new Map(
    docs.map(doc => [doc.docId, doc.content || ''] as const)
  )
  const rawExtractions = docs.map(extractDocStructure)

  return attachIncludeMetadata(rawExtractions, docContentsById)
}
