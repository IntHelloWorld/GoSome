import type { ExtractedParagraph } from './extracted-paragraph'
import type { SectionInfo } from './extracted-section'

export interface DocExtraction {
  docId: string
  name: string
  path: string
  sections: SectionInfo[]
  paragraphs: ExtractedParagraph[]
}

export interface UpdateSectionParams {
  docId: string
  from: number
  to: number
  title: string
}

export interface UpdateParagraphParams {
  docId: string
  paragraphId: string
  patch: Partial<ExtractedParagraph>
}

export interface RemoveSectionParams {
  docId: string
  from: number
  to: number
}
