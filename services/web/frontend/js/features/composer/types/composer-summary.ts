export type ComposerSummarySyncStatus =
  | 'empty'
  | 'text_unsynced'
  | 'summary_unsynced'
  | 'synced'

export type ComposerSummaryStatus =
  | 'pending'
  | 'generating'
  | 'completed'
  | 'error'
  | 'deleting'

export interface ComposerSummary {
  text: string
  hasRecord: boolean
  createdAt?: Date
  updatedAt?: Date
  language?: string
  status?: ComposerSummaryStatus
  paragraphHash?: string
  lastSyncAt?: Date
  errorTarget?: 'summary' | 'document'
  streamingText?: string
}

export interface ComposerSummaryDto {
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
  status: Exclude<ComposerSummaryStatus, 'deleting'>
  language: string
  syncStatus: ComposerSummarySyncStatus
  paragraphHash?: string
  lastSyncAt?: Date
  errorTarget?: 'summary' | 'document'
  streamingText?: string
}

export type ComposerSummaryDtoMap = Record<string, ComposerSummaryDto>
