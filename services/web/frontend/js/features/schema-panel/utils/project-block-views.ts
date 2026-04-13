import type {
  ComposerBlock,
  FigureBlock,
  ParagraphBlock,
  TableBlock,
} from '@/features/composer/types/composer'
import type {
  ComposerSummaryStatus,
  ComposerSummarySyncStatus,
} from '@/features/composer/types/composer-summary'
import type { ExtractedParagraph } from '../types/extracted-paragraph'

export type ParagraphEntryBlock = ParagraphBlock | FigureBlock | TableBlock

export interface SummaryView {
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
  status: ComposerSummaryStatus
  language: string
  syncStatus: ComposerSummarySyncStatus
  paragraphHash?: string
  lastSyncAt?: Date
  errorTarget?: 'summary' | 'document'
  streamingText?: string
}

export function isRenderableParagraphBlock(
  block: ComposerBlock
): block is ParagraphEntryBlock {
  return (
    block.type === 'paragraph' ||
    block.type === 'figure' ||
    block.type === 'table'
  )
}

export function toExtractedParagraph(block: ParagraphEntryBlock): ExtractedParagraph {
  if (!block.paragraphId) {
    throw new Error('Expected paragraph-compatible block.')
  }

  return {
    id: block.paragraphId,
    from: block.from ?? 0,
    to: block.to ?? 0,
    text: block.content ?? '',
    type: block.type === 'paragraph' ? 'paragraph' : 'environment',
    sectionTitle: block.sectionTitle,
    sectionLevel: block.sectionLevel,
    environmentType:
      block.type === 'figure' || block.type === 'table' ? block.type : undefined,
    imagePaths: block.type === 'figure' ? block.imagePaths : undefined,
    caption: block.caption,
    isTextUnsynced: block.syncStatus === 'text_unsynced',
  }
}

export function toSummaryView(block: ParagraphEntryBlock): SummaryView | undefined {
  if (
    !block.summary.hasRecord &&
    !block.summary.text.trim() &&
    !block.summary.streamingText &&
    !block.summary.errorTarget &&
    block.summary.status === undefined
  ) {
    return undefined
  }

  return {
    id: block.paragraphId ?? block.id,
    docId: block.docId ?? 'default',
    paragraphId: block.paragraphId ?? block.id,
    from: block.from ?? 0,
    to: block.to ?? 0,
    summary: block.summary.text,
    sectionTitle: block.sectionTitle,
    sectionLevel: block.sectionLevel,
    createdAt: block.summary.createdAt ?? new Date(),
    updatedAt: block.summary.updatedAt ?? new Date(),
    status: block.summary.status ?? 'completed',
    language: block.summary.language ?? 'en',
    syncStatus: block.syncStatus ?? 'empty',
    paragraphHash: block.summary.paragraphHash,
    lastSyncAt: block.summary.lastSyncAt,
    errorTarget: block.summary.errorTarget,
    streamingText: block.summary.streamingText,
  }
}
