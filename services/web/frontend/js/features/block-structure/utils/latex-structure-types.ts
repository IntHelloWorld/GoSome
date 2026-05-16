import type { IncludedFileInfo } from '../types/document-extraction'
import type { ExtractedParagraph } from '../types/extracted-paragraph'
import type { SectionInfo } from '../types/extracted-section'

export interface LatexExtractionState {
  sections: SectionInfo[]
  paragraphs: ExtractedParagraph[]
  includedFiles: IncludedFileInfo[]
}
