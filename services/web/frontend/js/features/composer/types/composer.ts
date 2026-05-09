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
  | 'subsubsection'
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

export type ComposerBlockIdentity =
  | {
      kind: 'document'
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
  { kind: 'document' } | { kind: 'file' }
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

export interface ComposerDocumentBlock extends ComposerBlockBase {
  type: 'document'
}

export interface ComposerFileBlock extends ComposerBlockBase {
  type: 'file'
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
  type: 'section' | 'subsection' | 'subsubsection'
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
  if (block.type === 'file') {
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
    block.type === 'section' ||
    block.type === 'subsection' ||
    block.type === 'subsubsection'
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
  if (block.kind === 'document') {
    return {
      kind: 'document',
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
      block.type === 'document'
        ? 'document'
        : block.type === 'file'
          ? block.identity.kind === 'include'
            ? 'include'
            : 'file'
          : block.type === 'section' ||
              block.type === 'subsection' ||
              block.type === 'subsubsection'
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
