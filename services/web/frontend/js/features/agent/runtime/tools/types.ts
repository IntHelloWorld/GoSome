import type { ProjectSnapshot } from '@/infrastructure/project-snapshot'
import type { OpenDocuments } from '@/features/ide-react/editor/open-documents'
import type { DocumentContainer } from '@/features/ide-react/editor/document-container'
import type { Folder } from '@ol-types/folder'
import type {
  ComposerBlock,
  ComposerDocument,
} from '@/features/composer/types/composer'
import type {
  ComposerCommand,
  ComposerCommandResult,
} from '@/features/composer/hooks/use-composer-commands'

export interface SourceDocumentAccess {
  docId: string
  text: string
  path?: string
  applyFullText: (nextText: string) => Promise<void>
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
  saveParagraphSummary: (blockId: string, summary: string) => Promise<void>
  createOperationId: () => string
}

export interface CreateDocContext {
  projectId: string
  fileTreeData: Folder
  createOperationId: () => string
  getCreatedDocId: (path: string) => string | undefined
  registerCreatedDoc: (path: string, docId: string) => void
  getCreatedFolder: (path: string) => Folder | undefined
  registerCreatedFolder: (path: string, folder: Folder) => void
}

export interface ComposerBlockCommandContext {
  blocksById: Record<string, ComposerBlock>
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
  saveParagraphSummary: (blockId: string, summary: string) => Promise<void>
  ensureSourceDocumentAccess: EnsureSourceDocumentAccess
}

export type BackgroundDocument = DocumentContainer
