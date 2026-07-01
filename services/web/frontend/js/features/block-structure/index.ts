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
  extractLatexStructure,
  parseLatex,
} from './utils/latex-structure-extraction'
export {
  buildParagraphWrappingChanges,
  findUnmarkedLatexParagraphRuns,
  getLatexDocumentBodyRanges,
  type LatexParagraphRun,
  type ParagraphWrappingChange,
  type TextRange,
} from './utils/latex-paragraph-runs'
export {
  createBlockParagraphId,
  findContentRegions,
  isContentEndMarker,
  isContentStartMarker,
  parseContentStartMarker,
} from './utils/paragraph-markers'
export {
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
