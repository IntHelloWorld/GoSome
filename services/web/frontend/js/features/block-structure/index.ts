export {
  ProjectStructureProvider,
  useProjectStructureContext,
} from './context/project-structure-context'
export { useProjectStructure } from './hooks/use-project-structure'
export type {
  DocExtraction,
  RemoveSectionParams,
  UpdateParagraphParams,
  UpdateSectionParams,
} from './types/document-extraction'
export type {
  ExtractedParagraph,
  ParagraphType,
} from './types/extracted-paragraph'
export type { SectionInfo } from './types/extracted-section'
export {
  extractParagraphsFromMarkers,
  extractSectionsFromTree,
  parseLatex,
} from './utils/latex-structure-extraction'
export {
  createBlockParagraphId,
  findContentRegions,
  getParagraphMarkerIdChanges,
  getLegacyMarkerIdChanges,
  isContentEndMarker,
  isContentStartMarker,
  LEGACY_CONTENT_START_MARKER,
  parseContentStartMarker,
} from './utils/paragraph-markers'
export {
  extractIncludedFileMarkers,
  findIncludedFileMarkerById,
  getIncludeMarkerFixChanges,
  parseIncludeMarker,
} from './utils/include-markers'
