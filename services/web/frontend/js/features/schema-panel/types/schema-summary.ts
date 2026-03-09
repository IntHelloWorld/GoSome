export type SyncStatus = 'empty' | 'text_unsynced' | 'summary_unsynced' | 'synced' | 'generating' | 'error'

export interface SchemaSummary {
  id: string
  docId: string
  paragraphId: string
  from: number
  to: number
  summary: string
  sectionTitle?: string
  sectionLevel?: number
  createdAt: Date
  updatedAt: Date
  status: 'pending' | 'generating' | 'completed' | 'error'
  language: string
  syncStatus: SyncStatus
  paragraphHash?: string
  lastSyncAt?: Date
  errorTarget?: 'summary' | 'document'
  streamingText?: string
  isVirtual?: boolean
  insertAfter?: string
  insertPosition?: number
  position?: 'above' | 'below'
  anchorParagraphId?: string
  syncStatusOverride?: 'synced' | 'summary_unsynced' | 'text_unsynced' | null
}

export type SchemaSummaries = Record<string, SchemaSummary>

export type ParagraphType = 'paragraph' | 'environment'

export interface ExtractedParagraph {
  id: string
  from: number
  to: number
  text: string
  type: ParagraphType
  sectionTitle?: string
  sectionLevel?: number

  environmentType?: string
  imagePaths?: string[]
  caption?: string
  label?: string

  /** 段落文本中是否包含 \section{} 等章节定义命令 */
  containsSectionCommand?: boolean
}
