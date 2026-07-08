import type { ProjectSnapshot } from '@/infrastructure/project-snapshot'
import type { OpenDocuments } from '@/features/ide-react/editor/open-documents'
import type { DocumentContainer } from '@/features/ide-react/editor/document-container'
import type { Folder } from '@ol-types/folder'
import type {
  ComposerBlock,
  ComposerDocument,
  ComposerSyncStatus,
} from '@/features/composer/types/composer'
import type { ComposerSummaryDto } from '@/features/composer/types/composer-summary'
import type {
  ComposerCommand,
  ComposerCommandResult,
} from '@/features/composer/hooks/use-composer-commands'
import type { AgentOperationOrigin, AgentTurnOrigin } from '../../types/agent'

export interface SourceDocumentAccess {
  docId: string
  text: string
  version: number
  path?: string
  getLatestSnapshot: () => { text: string; version: number }
  applyFullText: (
    nextText: string,
    options?: { origin?: AgentOperationOrigin }
  ) => Promise<void>
}

export interface BlockSourceRange {
  block: ComposerBlock
  docId: string
  path: string
  from: number
  to: number
}

export interface AgentSearchLineResult {
  path: string
  blockId: string
  lineNumber: number
  context: string
}

export interface ResolvedDoc {
  docId: string
  path: string
}

export type EnsureSourceDocumentAccess = (
  docId: string,
  path?: string
) => Promise<SourceDocumentAccess>

export interface SourceDocumentAccessContext {
  currentDocument?: DocumentContainer | null
  openDocs: OpenDocuments
}

export interface ReadSourceContext {
  blocksById: Record<string, ComposerBlock>
  sourceDocuments: ComposerDocument['sourceDocuments']
  openDocs: OpenDocuments
  projectSnapshot: ProjectSnapshot
}

export interface SearchSourceContext {
  blocksById: Record<string, ComposerBlock>
  sourceDocuments: ComposerDocument['sourceDocuments']
  openDocs: OpenDocuments
  projectSnapshot: ProjectSnapshot
}

export interface EditSummaryContext {
  blocksById: Record<string, ComposerBlock>
  saveParagraphSummary: (
    blockId: string,
    summary: string,
    options: {
      origin?: AgentOperationOrigin
      syncStatus: Extract<ComposerSyncStatus, 'synced' | 'source_stale'>
      expectedVersion?: number
    }
  ) => Promise<ComposerSummaryDto>
  saveParagraphSummaryForBlock?: (
    block: ComposerBlock,
    summary: string,
    options: {
      origin?: AgentOperationOrigin
      syncStatus: Extract<ComposerSyncStatus, 'synced' | 'source_stale'>
      expectedVersion?: number
    }
  ) => Promise<ComposerSummaryDto>
  summarySyncStatus: Extract<ComposerSyncStatus, 'synced' | 'source_stale'>
  createOperationId: () => string
  origin: AgentTurnOrigin
}

export interface CreateDocContext {
  projectId: string
  fileTreeData: Folder
  createOperationId: () => string
  getOrigin: () => AgentOperationOrigin
}

export interface DeleteDocContext {
  projectId: string
  fileTreeData: Folder
  createOperationId: () => string
  getOrigin: () => AgentOperationOrigin
}

export interface ComposerBlockCommandContext {
  blocksById: Record<string, ComposerBlock>
  sourceDocuments: ComposerDocument['sourceDocuments']
  resolveDocByPath: (path: string) => ResolvedDoc | null
  dispatchComposerCommand: (
    command: ComposerCommand
  ) => Promise<ComposerCommandResult>
  createOperationId: () => string
}

export interface ApplyPatchContext {
  resolveDocByPath: (path: string) => ResolvedDoc | null
  ensureSourceDocumentAccess: EnsureSourceDocumentAccess
  createOperationId: () => string
}

export interface RollbackContext {
  blocksById: Record<string, ComposerBlock>
  saveParagraphSummary: (
    blockId: string,
    summary: string,
    options: {
      origin?: AgentOperationOrigin
      syncStatus: Extract<ComposerSyncStatus, 'synced'>
    }
  ) => Promise<ComposerSummaryDto>
  ensureSourceDocumentAccess: EnsureSourceDocumentAccess
}

export type BackgroundDocument = DocumentContainer
