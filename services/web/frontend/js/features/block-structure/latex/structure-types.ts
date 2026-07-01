import type { IncludedFileInfo } from '../model/document-extraction'
import type { ExtractedParagraph } from '../model/extracted-paragraph'
import type { SectionInfo } from '../model/extracted-section'

export interface LatexExtractionState {
  sections: SectionInfo[]
  paragraphs: ExtractedParagraph[]
  includedFiles: IncludedFileInfo[]
}
