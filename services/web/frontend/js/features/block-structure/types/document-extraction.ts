import type { ExtractedParagraph } from './extracted-paragraph'
import type { SectionInfo } from './extracted-section'

export interface IncludedFileInfo {
  docId: string
  markerId: string
  from: number
  to?: number
}

export interface DocExtraction {
  docId: string
  name: string
  path: string
  includedByDocId?: string | null
  includeMarkerId?: string | null
  includeCommandFrom?: number
  includeCommandTo?: number
  includedFiles?: IncludedFileInfo[]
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
