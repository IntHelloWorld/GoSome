export type ComposerSummarySyncStatus =
  | 'empty'
  | 'summary_stale'
  | 'source_stale'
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
  status?: ComposerSummaryStatus
  summaryVersion?: number
  errorTarget?: 'summary' | 'document'
  streamingText?: string
}

export interface ComposerSummaryDto {
  paragraphId: string
  summary: string
  syncStatus: ComposerSummarySyncStatus
  summaryVersion?: number
}

export type ComposerSummaryDtoMap = Record<string, ComposerSummaryDto>
