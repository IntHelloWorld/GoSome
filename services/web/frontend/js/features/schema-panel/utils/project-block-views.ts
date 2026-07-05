import type {
  ComposerBlock,
  FigureBlock,
  ParagraphBlock,
  TableBlock,
} from '@/features/composer/types/composer'
import {
  COMPOSER_BLOCK_TYPE,
  getComposerIdentityId,
  isComposerCaptionBlock,
  isComposerContentBlock,
} from '@/features/composer/types/composer'
import type {
  ComposerSummaryStatus,
  ComposerSummarySyncStatus,
} from '@/features/composer/types/composer-summary'
import type { ExtractedParagraph } from '@/features/block-structure'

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
  return isComposerContentBlock(block)
}

export function toExtractedParagraph(block: ParagraphEntryBlock): ExtractedParagraph {
  const paragraphId = getComposerIdentityId(block, 'paragraph')
  if (!paragraphId) {
    throw new Error('Expected paragraph-compatible block.')
  }

  return {
    id: paragraphId,
    from: block.from ?? 0,
    to: block.to ?? 0,
    text: block.content ?? '',
    type:
      block.type === COMPOSER_BLOCK_TYPE.PARAGRAPH
        ? 'paragraph'
        : 'environment',
    sectionTitle: block.sectionTitle,
    sectionLevel: block.sectionLevel,
    environmentType:
      isComposerCaptionBlock(block) ? block.type : undefined,
    imagePaths:
      block.type === COMPOSER_BLOCK_TYPE.FIGURE ? block.imagePaths : undefined,
    caption: block.caption,
    isSummaryStale: block.syncStatus === 'summary_stale',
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

  const paragraphId = getComposerIdentityId(block, 'paragraph')

  return {
    id: paragraphId ?? block.id,
    docId: block.docId ?? 'default',
    paragraphId: paragraphId ?? block.id,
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
