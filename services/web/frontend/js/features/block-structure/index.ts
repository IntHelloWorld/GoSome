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
} from './model/document-extraction'
export type {
  ExtractedParagraph,
  ParagraphType,
} from './model/extracted-paragraph'
export type { SectionInfo } from './model/extracted-section'
export {
  extractLatexStructure,
  parseLatex,
} from './latex/structure-extraction'
export {
  buildParagraphWrappingChanges,
  findUnmarkedLatexParagraphRuns,
  getLatexDocumentBodyRanges,
  type LatexParagraphRun,
  type ParagraphWrappingChange,
  type TextRange,
} from './latex/paragraph-runs'
export {
  createBlockParagraphId,
  findContentRegions,
  isContentEndMarker,
  isContentStartMarker,
  parseContentStartMarker,
} from './markers/paragraph-markers'
export {
  extractIncludedFileReferences,
  extractIncludedFileMarkers,
  findIncludedFileMarkerById,
  parseIncludeMarker,
} from './markers/include-markers'
export {
  getMarkerNormalizationChanges,
  MarkerNormalizationVisitor,
  type MarkerNormalizationChange,
  type MarkerNormalizationParams,
} from './markers/normalization/marker-normalization-visitor'
