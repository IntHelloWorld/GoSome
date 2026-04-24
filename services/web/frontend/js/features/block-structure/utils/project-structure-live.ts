import type { ChangeSet } from '@codemirror/state'
import type { DocExtraction } from '../types/document-extraction'

export interface LiveProjectStructureState {
  generation: number
  docId: string | null
  docObj: any
  text: string
  extraction: DocExtraction | null
  includedFiles: Map<
    string,
    {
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
        affectedParagraphIds.add(paragraph.id)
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
  includedFiles.forEach((match, includedDocId) => {
    includedFiles.set(includedDocId, {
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
        isTextUnsynced:
          paragraph.isTextUnsynced || affectedParagraphIds.has(paragraph.id),
      })),
    },
    includedFiles,
  }
}

function getLiveIncludedFiles(liveState: LiveProjectStructureState) {
  return Array.from(liveState.includedFiles, ([docId, match]) => ({
    docId,
    markerId: match.markerId,
    from: match.from,
    to: match.to,
  }))
}

export function mergeLiveExtractionIntoExtractions(
  extractions: DocExtraction[],
  liveState: LiveProjectStructureState,
  stateGeneration: number
) {
  const live = liveState.extraction
  if (!live || liveState.generation < stateGeneration) {
    return extractions
  }

  const liveIncludedFiles = getLiveIncludedFiles(liveState)
  let foundLiveDoc = false
  const merged = extractions.map(extraction => {
    if (extraction.docId !== live.docId) {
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

  return merged
}
