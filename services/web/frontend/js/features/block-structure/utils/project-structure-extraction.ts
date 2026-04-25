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

export function attachIncludeMetadata(
  extractions: DocExtraction[],
  docContentsById: Map<string, string>
) {
  const includeMetadataByHostDocId = new Map<
    string,
    ReturnType<typeof extractIncludedFileMarkers>
  >()
  const includedFilesByHostDocId = groupIncludedFilesByHostDocId(extractions)

  for (const extraction of extractions) {
    const matches = extractIncludedFileMarkers(
      docContentsById.get(extraction.docId) ?? '',
      extraction.path,
      getIncludeMarkerCandidates(extractions, extraction.docId)
    )

    if (matches.length > 0) {
      includeMetadataByHostDocId.set(extraction.docId, matches)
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
    let matchedIncludeOnHost:
      | ReturnType<typeof extractIncludedFileMarkers>[number]
      | null = null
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

export function buildProjectExtractions(docs: ProjectStructureDoc[]) {
  const docContentsById = new Map(
    docs.map(doc => [doc.docId, doc.content || ''] as const)
  )
  const rawExtractions = docs.map(extractDocStructure)

  return attachIncludeMetadata(rawExtractions, docContentsById)
}
