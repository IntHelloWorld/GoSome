export {
  clearProjectSourceDocumentCache,
  fetchProjectSourceDocumentFresh,
  fetchProjectSourceDocuments,
} from './project-source-documents'
export {
  attachIncludeMetadata,
  buildProjectExtractions,
  clearProjectStructureExtractionCache,
  extractSourceDocumentStructure,
  getIncludeMarkerCandidates,
  type ProjectSourceDocument,
} from './project-structure-extraction'
export {
  createEmptyLiveProjectStructureState,
  extractionsEqual,
  getAffectedParagraphIds,
  getRemovedParagraphIds,
  hasDuplicateMarkerIds,
  mapLiveStateThroughDocumentChange,
  mergeLiveExtractionIntoExtractions,
  type LiveProjectStructureState,
} from './project-structure-live'
