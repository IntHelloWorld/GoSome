export {
  ProjectStructureProvider,
  ProjectStructureSyncBridge,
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
  createLatexExtractionContext,
  createLatexStructureExtractors,
  coreLatexStructureExtractors,
  extractLatexStructure,
  extractParagraphsFromMarkers,
  extractSectionsFromTree,
  paragraphStructureExtractor,
  parseLatex,
  sectionStructureExtractor,
} from './utils/latex-structure-extraction'
export {
  createBlockParagraphId,
  findContentRegions,
  isContentEndMarker,
  isContentStartMarker,
  parseContentStartMarker,
} from './utils/paragraph-markers'
export {
  createIncludeStructureExtractor,
  extractIncludedFileReferences,
  extractIncludedFileMarkers,
  findIncludedFileMarkerById,
  parseIncludeMarker,
} from './utils/include-markers'
export {
  getMarkerNormalizationChanges,
  MarkerNormalizationVisitor,
  type MarkerNormalizationChange,
  type MarkerNormalizationParams,
} from './utils/marker-normalization-visitor'
