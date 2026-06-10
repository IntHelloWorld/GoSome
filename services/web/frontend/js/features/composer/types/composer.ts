import type { SectionInfo } from '@/features/block-structure'
import type {
  ComposerSummary,
  ComposerSummarySyncStatus,
} from './composer-summary'

export const COMPOSER_BLOCK_TYPE = {
  ROOT: 'root',
  FILE: 'file',
  SECTION: 'section',
  SUBSECTION: 'subsection',
  SUBSUBSECTION: 'subsubsection',
  PARAGRAPH: 'paragraph',
  FIGURE: 'figure',
  TABLE: 'table',
} as const

export type ComposerBlockType =
  (typeof COMPOSER_BLOCK_TYPE)[keyof typeof COMPOSER_BLOCK_TYPE]

export type ComposerInsertBlockKind = ComposerBlockType | 'include'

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

export type ComposerBlockIdentity =
  | {
      kind: 'root'
      id: 'doc'
    }
  | {
      kind: 'include'
      id: string
    }
  | {
      kind: 'file'
      id: string
    }
  | {
      kind: 'section'
      id: string
    }
  | {
      kind: 'paragraph'
      id: string
    }

export type ComposerSourceIdentity = Exclude<
  ComposerBlockIdentity,
  { kind: 'root' } | { kind: 'file' }
>

export interface ComposerBlockBase {
  id: string
  type: ComposerBlockType
  identity: ComposerBlockIdentity
  parentId: string | null
  childIds: string[]
  order: number
  docId?: string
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

export interface ComposerRootBlock extends ComposerBlockBase {
  type: typeof COMPOSER_BLOCK_TYPE.ROOT
}

export interface ComposerFileBlock extends ComposerBlockBase {
  type: typeof COMPOSER_BLOCK_TYPE.FILE
  path?: string
  hostDocId?: string | null
}

export interface ComposerSourceDocument {
  docId: string
  name: string
  path: string
  sections: SectionInfo[]
}

export interface SectionBlock extends ComposerBlockBase {
  type:
    | typeof COMPOSER_BLOCK_TYPE.SECTION
    | typeof COMPOSER_BLOCK_TYPE.SUBSECTION
    | typeof COMPOSER_BLOCK_TYPE.SUBSUBSECTION
  goal?: string
  claims?: string[]
}

export interface ParagraphBlock extends ComposerBlockBase {
  type: typeof COMPOSER_BLOCK_TYPE.PARAGRAPH
  role?: string
  syncStatus: ComposerSyncStatus
}

export interface FigureBlock extends ComposerBlockBase {
  type: typeof COMPOSER_BLOCK_TYPE.FIGURE
  caption?: string
  takeaway?: string
  imagePaths?: string[]
  syncStatus: ComposerSyncStatus
}

export interface TableBlock extends ComposerBlockBase {
  type: typeof COMPOSER_BLOCK_TYPE.TABLE
  caption?: string
  takeaway?: string
  syncStatus: ComposerSyncStatus
}

export type ComposerBlock =
  | ComposerRootBlock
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

export function isComposerRootBlock(
  block: ComposerBlock | null | undefined
): block is ComposerRootBlock {
  return block?.type === COMPOSER_BLOCK_TYPE.ROOT
}

export function isComposerFileBlock(
  block: ComposerBlock | null | undefined
): block is ComposerFileBlock {
  return block?.type === COMPOSER_BLOCK_TYPE.FILE
}

export function isComposerSectionBlock(
  block: ComposerBlock | null | undefined
): block is SectionBlock {
  return (
    block?.type === COMPOSER_BLOCK_TYPE.SECTION ||
    block?.type === COMPOSER_BLOCK_TYPE.SUBSECTION ||
    block?.type === COMPOSER_BLOCK_TYPE.SUBSUBSECTION
  )
}

export function isComposerContentBlock(
  block: ComposerBlock | null | undefined
): block is ParagraphBlock | FigureBlock | TableBlock {
  return (
    block?.type === COMPOSER_BLOCK_TYPE.PARAGRAPH ||
    block?.type === COMPOSER_BLOCK_TYPE.FIGURE ||
    block?.type === COMPOSER_BLOCK_TYPE.TABLE
  )
}

export function isComposerCaptionBlock(
  block: ComposerBlock | null | undefined
): block is FigureBlock | TableBlock {
  return (
    block?.type === COMPOSER_BLOCK_TYPE.FIGURE ||
    block?.type === COMPOSER_BLOCK_TYPE.TABLE
  )
}

export function getComposerIdentityId(
  block: Pick<ComposerBlock, 'identity'>,
  kind?: ComposerBlockIdentity['kind']
): string | null {
  if (kind && block.identity.kind !== kind) {
    return null
  }

  return block.identity.id
}

export function getComposerSourceIdentity(
  block: Pick<ComposerBlock, 'type' | 'identity'>
): ComposerSourceIdentity | null {
  if (block.type === COMPOSER_BLOCK_TYPE.FILE) {
    if (block.identity.kind !== 'include') {
      return null
    }

    const id = getComposerIdentityId(block, 'include')
    return id
      ? {
          kind: 'include',
          id,
        }
      : null
  }

  if (
    block.type === COMPOSER_BLOCK_TYPE.SECTION ||
    block.type === COMPOSER_BLOCK_TYPE.SUBSECTION ||
    block.type === COMPOSER_BLOCK_TYPE.SUBSUBSECTION
  ) {
    const id = getComposerIdentityId(block, 'section')
    return id
      ? {
          kind: 'section',
          id,
        }
      : null
  }

  const id = getComposerIdentityId(block, 'paragraph')
  return id
    ? {
        kind: 'paragraph',
        id,
      }
    : null
}

export function createComposerBlockIdentity(
  block: {
    kind: ComposerBlockIdentity['kind']
    id: string
  }
): ComposerBlockIdentity {
  if (block.kind === 'root') {
    return {
      kind: 'root',
      id: 'doc',
    }
  }

  if (block.kind === 'include') {
    return {
      kind: 'include',
      id: block.id,
    }
  }

  if (block.kind === 'file') {
    return {
      kind: 'file',
      id: block.id,
    }
  }

  if (block.kind === 'section') {
    return {
      kind: 'section',
      id: block.id,
    }
  }

  return {
    kind: 'paragraph',
    id: block.id,
  }
}

export function ensureComposerBlockIdentity(block: ComposerBlock): ComposerBlock {
  const expectedIdentity = createComposerBlockIdentity({
    kind:
      block.type === COMPOSER_BLOCK_TYPE.ROOT
        ? 'root'
        : block.type === COMPOSER_BLOCK_TYPE.FILE
          ? block.identity.kind === 'include'
            ? 'include'
            : 'file'
          : block.type === COMPOSER_BLOCK_TYPE.SECTION ||
              block.type === COMPOSER_BLOCK_TYPE.SUBSECTION ||
              block.type === COMPOSER_BLOCK_TYPE.SUBSUBSECTION
            ? 'section'
            : 'paragraph',
    id: block.identity.id,
  })
  if (
    block.identity &&
    block.identity.kind === expectedIdentity.kind &&
    block.identity.id === expectedIdentity.id
  ) {
    return block
  }

  return {
    ...block,
    identity: expectedIdentity,
  }
}

export function normalizeComposerDocument(
  document: ComposerDocument
): ComposerDocument {
  let changed = false
  const blocks = Object.fromEntries(
    Object.entries(document.blocks).map(([blockId, block]) => {
      const normalizedBlock = ensureComposerBlockIdentity(block)
      if (normalizedBlock !== block) {
        changed = true
      }

      return [blockId, normalizedBlock]
    })
  )

  return changed ? { ...document, blocks } : document
}
