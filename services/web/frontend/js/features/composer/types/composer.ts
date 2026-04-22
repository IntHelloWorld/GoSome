import type { SectionInfo } from '@/features/block-structure'
import type {
  ComposerSummary,
  ComposerSummarySyncStatus,
} from './composer-summary'

export type ComposerBlockType =
  | 'document'
  | 'file'
  | 'section'
  | 'subsection'
  | 'paragraph'
  | 'figure'
  | 'table'

export type ComposerSyncStatus = ComposerSummarySyncStatus

export interface ComposerSourceLink {
  projectId: string
  docId: string
  sourceEntityId?: string
  from?: number
  to?: number
  sourceHash?: string
  lastSourceSyncAt?: string
}

export interface ComposerBlockBase {
  id: string
  type: ComposerBlockType
  parentId: string | null
  childIds: string[]
  order: number
  docId?: string
  paragraphId?: string
  sourceEntityId?: string
  sectionTitle?: string
  sectionLevel?: number
  from?: number
  to?: number
  title?: string
  content?: string
  summary: ComposerSummary
  caption?: string
  notes?: string
  sourceLinks: ComposerSourceLink[]
  lastEditedAt?: string
  lastAppliedAt?: string
  lastImportedAt?: string
}

export interface ComposerDocumentBlock extends ComposerBlockBase {
  type: 'document'
}

export interface ComposerFileBlock extends ComposerBlockBase {
  type: 'file'
  path?: string
  hostDocId?: string | null
  includeCommandFrom?: number
  includeCommandTo?: number
}

export interface ComposerSourceDocument {
  docId: string
  name: string
  path: string
  sections: SectionInfo[]
}

export interface SectionBlock extends ComposerBlockBase {
  type: 'section' | 'subsection'
  goal?: string
  claims?: string[]
}

export interface ParagraphBlock extends ComposerBlockBase {
  type: 'paragraph'
  role?: string
  syncStatus: ComposerSyncStatus
}

export interface FigureBlock extends ComposerBlockBase {
  type: 'figure'
  caption?: string
  takeaway?: string
  imagePaths?: string[]
  syncStatus: ComposerSyncStatus
}

export interface TableBlock extends ComposerBlockBase {
  type: 'table'
  caption?: string
  takeaway?: string
  syncStatus: ComposerSyncStatus
}

export type ComposerBlock =
  | ComposerDocumentBlock
  | ComposerFileBlock
  | SectionBlock
  | ParagraphBlock
  | FigureBlock
  | TableBlock

export interface ComposerDocument {
  version: number
  rootId: string
  blocks: Record<string, ComposerBlock>
  sourceDocuments: Record<string, ComposerSourceDocument>
}
