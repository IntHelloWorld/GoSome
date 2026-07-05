import type { ChangeSet } from '@codemirror/state'
import type { DocExtraction } from '../model/document-extraction'

export interface LiveProjectStructureState {
  generation: number
  docId: string | null
  docObj: any
  text: string
  extraction: DocExtraction | null
  includedFiles: Map<
    string,
    {
      docId: string
      markerId: string
      from: number
      to: number
    }
  >
}

export function createEmptyLiveProjectStructureState(): LiveProjectStructureState {
  return {
    generation: 0,
    docId: null,
    docObj: null,
    text: '',
    extraction: null,
    includedFiles: new Map(),
  }
}

function rangesOverlap(
  changeFrom: number,
  changeTo: number,
  paragraphFrom: number,
  paragraphTo: number
) {
  return changeFrom <= paragraphTo && changeTo >= paragraphFrom
}

export function getAffectedParagraphIds(
  changes: ChangeSet,
  extraction: DocExtraction
) {
  const affectedParagraphIds = new Set<string>()

  changes.iterChanges((fromA: number, toA: number) => {
    for (const paragraph of extraction.paragraphs) {
      if (rangesOverlap(fromA, toA, paragraph.from, paragraph.to)) {
        if (paragraph.id) {
          affectedParagraphIds.add(paragraph.id)
        }
      }
    }
  })

  return affectedParagraphIds
}

export function mapLiveStateThroughDocumentChange(params: {
  live: LiveProjectStructureState
  generation: number
  docObj: unknown
  text: string
  changes: ChangeSet
  affectedParagraphIds: Set<string>
}) {
  const { live, generation, docObj, text, changes, affectedParagraphIds } = params
  if (!live.extraction) {
    return live
  }

  const includedFiles = new Map(live.includedFiles)
  includedFiles.forEach((match, key) => {
    includedFiles.set(key, {
      docId: match.docId,
      markerId: match.markerId,
      from: changes.mapPos(match.from, 1),
      to: changes.mapPos(match.to, -1),
    })
  })

  return {
    ...live,
    generation,
    docObj,
    text,
    extraction: {
      ...live.extraction,
      paragraphs: live.extraction.paragraphs.map(paragraph => ({
        ...paragraph,
        from: changes.mapPos(paragraph.from, 1),
        to: changes.mapPos(paragraph.to, -1),
        isSummaryStale:
          paragraph.isSummaryStale ||
          Boolean(paragraph.id && affectedParagraphIds.has(paragraph.id)),
      })),
    },
    includedFiles,
  }
}

function getLiveIncludedFiles(liveState: LiveProjectStructureState) {
  return Array.from(liveState.includedFiles, ([, match]) => ({
    docId: match.docId,
    markerId: match.markerId,
    from: match.from,
    to: match.to,
  }))
}

function getLiveIncludeByDocId(liveState: LiveProjectStructureState) {
  const liveDocId = liveState.extraction?.docId
  if (!liveDocId) {
    return new Map<
      string,
      {
        includedByDocId: string
        includeMarkerId: string
        includeCommandFrom: number
        includeCommandTo: number
      }
    >()
  }

  return new Map(
    Array.from(liveState.includedFiles, ([, match]) => [
      match.docId,
      {
        includedByDocId: liveDocId,
        includeMarkerId: match.markerId,
        includeCommandFrom: match.from,
        includeCommandTo: match.to,
      },
    ])
  )
}

function orderLiveIncludedExtractions(
  extractions: DocExtraction[],
  liveDocId: string,
  liveIncludedFiles: ReturnType<typeof getLiveIncludedFiles>
) {
  if (liveIncludedFiles.length === 0) {
    return extractions
  }

  const includedDocIds = new Set(liveIncludedFiles.map(match => match.docId))
  const includedExtractionsById = new Map(
    extractions
      .filter(extraction => includedDocIds.has(extraction.docId))
      .map(extraction => [extraction.docId, extraction] as const)
  )

  if (includedExtractionsById.size === 0) {
    return extractions
  }

  const orderedIncludedExtractions = [...liveIncludedFiles]
    .sort((left, right) => left.from - right.from)
    .map(match => includedExtractionsById.get(match.docId))
    .filter((extraction): extraction is DocExtraction => Boolean(extraction))
  const withoutIncludedExtractions = extractions.filter(
    extraction => !includedDocIds.has(extraction.docId)
  )
  const liveDocIndex = withoutIncludedExtractions.findIndex(
    extraction => extraction.docId === liveDocId
  )

  if (liveDocIndex === -1) {
    return extractions
  }

  return [
    ...withoutIncludedExtractions.slice(0, liveDocIndex + 1),
    ...orderedIncludedExtractions,
    ...withoutIncludedExtractions.slice(liveDocIndex + 1),
  ]
}

function collectExtractionMarkerIds(extraction: DocExtraction) {
  return [
    ...extraction.sections.map(section => section.id),
    ...extraction.paragraphs.map(paragraph => paragraph.id),
    ...extraction.includedFiles.map(includedFile => includedFile.markerId),
  ].filter((id): id is string => Boolean(id))
}

export function hasDuplicateMarkerIds(extractions: DocExtraction[]) {
  const seen = new Set<string>()

  for (const extraction of extractions) {
    for (const id of collectExtractionMarkerIds(extraction)) {
      if (seen.has(id)) {
        return true
      }

      seen.add(id)
    }
  }

  return false
}

export function getRemovedParagraphIds(
  previousExtraction: DocExtraction | null | undefined,
  nextExtraction: DocExtraction
) {
  if (!previousExtraction || previousExtraction.docId !== nextExtraction.docId) {
    return []
  }

  const nextIds = new Set(
    nextExtraction.paragraphs
      .map(paragraph => paragraph.id)
      .filter((id): id is string => Boolean(id))
  )

  return previousExtraction.paragraphs
    .map(paragraph => paragraph.id)
    .filter((id): id is string => Boolean(id))
    .filter(paragraphId => !nextIds.has(paragraphId))
}

export function extractionsEqual(
  previousExtraction: DocExtraction | null | undefined,
  nextExtraction: DocExtraction
) {
  return (
    JSON.stringify(previousExtraction ?? null) === JSON.stringify(nextExtraction)
  )
}

export function mergeLiveExtractionIntoExtractions(
  extractions: DocExtraction[],
  liveState: LiveProjectStructureState,
  stateGeneration: number
) {
  const live = liveState.extraction
  if (!live || liveState.generation <= stateGeneration) {
    return extractions
  }

  const liveIncludedFiles = getLiveIncludedFiles(liveState)
  const liveIncludedByDocId = getLiveIncludeByDocId(liveState)
  const liveIncludedDocIds = new Set(liveIncludedFiles.map(match => match.docId))
  let foundLiveDoc = false
  const merged = extractions.map(extraction => {
    if (extraction.docId !== live.docId) {
      const liveInclude = liveIncludedByDocId.get(extraction.docId)
      if (liveInclude) {
        return {
          ...extraction,
          ...liveInclude,
        }
      }

      if (liveIncludedDocIds.has(extraction.docId)) {
        return extraction
      }

      if (extraction.includedByDocId === live.docId) {
        return {
          ...extraction,
          includedByDocId: null,
          includeMarkerId: null,
          includeCommandFrom: undefined,
          includeCommandTo: undefined,
        }
      }

      return extraction
    }

    foundLiveDoc = true
    return {
      ...extraction,
      sections: live.sections,
      paragraphs: live.paragraphs,
      includedFiles: liveIncludedFiles,
    }
  })

  if (!foundLiveDoc) {
    merged.push({
      ...live,
      includedFiles: liveIncludedFiles,
    })
  }

  if (hasDuplicateMarkerIds(merged)) {
    return extractions
  }

  return orderLiveIncludedExtractions(merged, live.docId, liveIncludedFiles)
}
