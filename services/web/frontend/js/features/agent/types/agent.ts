import type {
  ComposerBlockType,
  ComposerInsertBlockKind,
  ComposerSyncStatus,
} from '@/features/composer/types/composer'

export type AgentRunStatus =
  | 'idle'
  | 'running'
  | 'cancelling'
  | 'waiting_confirmation'
  | 'waiting_patch_conflict'
  | 'applying'
  | 'completed'
  | 'error'
  | 'cancelled'

export type AgentPermissionMode = 'interactive' | 'autonomous'

export type AgentMode = 'reader' | 'writer' | 'composer' | 'compile'

export type AgentTurnOrigin = {
  kind: 'agent-turn'
  sessionId: string
  turnId: string
  runId: string
  timestamp: number
  phase?: 'formatter'
}

export type AgentRollbackOrigin = {
  kind: 'agent-rollback'
  sessionId: string
  turnId: string
  rollbackOfRunId: string
  runId: string
  timestamp: number
}

export type AgentOperationOrigin = AgentTurnOrigin | AgentRollbackOrigin

export type PaperAgentTool =
  | 'loadSkill'
  | 'readSource'
  | 'searchSource'
  | 'editSummary'
  | 'insertBlock'
  | 'deleteBlock'
  | 'createDoc'
  | 'deleteDoc'
  | 'compileLatex'
  | 'renderPdfImages'
  | 'analyzeImages'
  | 'analyzeProjectImages'
  | 'locatePdfPagesForSourceBlock'

export type AgentMessageKind =
  | 'text'
  | 'reasoning'
  | 'operations'
  | 'status'
  | 'error'
  | 'thinking'

export type AgentMessageContentPart =
  | { type: 'input_text'; text: string }
  | { type: 'input_image'; image_url: string; detail: 'high' }

export interface AgentVisualAttachment {
  id: string
  path: string
  name: string
  hash: string
  kind: 'image' | 'pdf'
  mimeType:
    | 'image/png'
    | 'image/jpeg'
    | 'image/webp'
    | 'image/svg+xml'
    | 'application/pdf'
  page?: number
}

export interface AgentToolActivity {
  id: string
  name: PaperAgentTool | 'apply_patch'
  input?: Record<string, unknown>
  status: 'running' | 'completed' | 'failed'
}

export interface AgentCompileResult {
  status: string
  pdfGenerated: boolean
  errorCount: number
  warningCount: number
  typesettingCount: number
  entries: Array<{
    level: string
    file?: string
    line?: number
    column?: number
    message: string
  }>
  stoppedOnFirstError: boolean
  pdfPageCount?: number
  pdfPageCountError?: {
    status: 'failed'
    message: string
  }
}

export interface AgentPatchConflictPrompt {
  id: string
  path: string
  status: 'pending' | 'retrying' | 'cancelled'
}

export type AgentOperationResource =
  | { kind: 'doc'; id: string; access: 'read' | 'write' }
  | { kind: 'file-tree'; access: 'read' | 'write' }
  | { kind: 'summary'; paragraphId: string; access: 'write' }
  | { kind: 'composer-block'; blockId: string; access: 'write' }

export interface AgentOperationBase {
  id: string
  origin?: AgentTurnOrigin
  dependsOn?: string[]
  resources: AgentOperationResource[]
  reviewDecision?: 'pending' | 'approved' | 'rejected'
  diffTarget?: {
    type: 'latex' | 'summary' | 'composer'
    absolutePath: string
  }
  diffLines?: Array<{
    kind: 'context' | 'added' | 'removed'
    content: string
    lineNumber?: number
  }>
  status?:
    | 'proposed'
    | 'applying'
    | 'applied'
    | 'skipped'
    | 'conflict'
    | 'cancelled'
    | 'error'
  error?: string
  rollback?: AgentRollbackOperation
}

export type AgentOperation =
  | (AgentOperationBase & {
      type: 'create-doc'
      docId: string
      path: string
      content: string
      createdFolders?: string[]
      includeIn?: {
        docId: string
        mode: 'input' | 'include'
      }
    })
  | (AgentOperationBase & {
      type: 'delete-entity'
      entityId: string
      entityType: 'doc' | 'file' | 'folder'
      reason: string
    })
  | (AgentOperationBase & {
      type: 'update-summary'
      blockId: string
      summary: string
      syncStatus: Extract<ComposerSyncStatus, 'synced' | 'source_stale'>
      expectedVersion?: number
    })
  | (AgentOperationBase & {
      type: 'insert-composer-block'
      targetBlockId: string
      insertedBlockId?: string
      position: 'before' | 'after'
      blockType: ComposerInsertBlockKind
      content: string
    })
  | (AgentOperationBase & {
      type: 'delete-composer-block'
      blockId: string
      mode: 'block' | 'sectionHeader'
      deleteIncludedFile?: boolean
      deleteProjectFile?: boolean
    })
  | (AgentOperationBase & {
      type: 'replace-paragraph-source'
      blockId: string
      latex: string
    })
  | (AgentOperationBase & {
      type: 'patch-doc'
      docId: string
      from: number
      to: number
      insert: string
      paragraphSyncStatus?: Extract<ComposerSyncStatus, 'synced'>
      normalizedBlocks?: Array<{
        blockId: string
      }>
      normalizedParagraphs?: Array<{
        blockId: string
      }>
      expectedVersion?: number
      expectedHash?: string
      path?: string
    })

export interface AgentChatMessage {
  id: string
  agentTurnId?: string
  role: 'user' | 'assistant' | 'system'
  kind: AgentMessageKind
  content?: string
  attachments?: AgentVisualAttachment[]
  phase?: 'commentary' | 'final_answer'
  toolActivities?: AgentToolActivity[]
  operations?: AgentOperation[]
  compileResult?: AgentCompileResult
  patchConflict?: AgentPatchConflictPrompt
  createdAt: string
}

export interface AgentSession {
  id: string
  projectId: string
  title: string
  createdAt: string
  updatedAt: string
  lastMessagePreview?: string
  messageCount: number
  contextBudget?: AgentContextBudget
}

export interface AgentContextBudget {
  inputTokens?: number
  outputTokens?: number
  totalTokens?: number
  contextWindowTokens?: number
  remainingTokens?: number
  usedRatio?: number
  model?: string
  updatedAt: string
}

export interface AgentRuntimeSessionState {
  sessionId: string
  stateVersion: number
  ownerClientId?: string
  isOwner: boolean
  contextBudget?: AgentContextBudget
}

export interface AgentContext {
  projectId: string
  currentDocId?: string
  currentDocName?: string
  files: Array<{
    id: string
    type: 'doc' | 'file' | 'folder'
    path: string
  }>
  composerOutline: Array<{
    blockId: string
    type: ComposerBlockType
    identity?: {
      kind: string
      id: string
    }
    title?: string
    summary?: string
    imagePaths?: string[]
    syncStatus?: ComposerSyncStatus
    docId?: string
    path?: string
    from?: number
    to?: number
    childIds?: string[]
    sourceLinks?: Array<{
      docId: string
      path?: string
      from?: number
      to?: number
      sourceEntityId?: string
    }>
  }>
}

export type AgentRollbackOperation =
  | {
      type: 'patch-doc'
      docId: string
      path: string
      beforeText: string
      afterText: string
    }
  | {
      type: 'update-summary'
      blockId: string
      beforeSummary: string
      afterSummary: string
      beforeSyncStatus: ComposerSyncStatus
    }

export interface AgentToolCall {
  id: string
  name: PaperAgentTool
  input: Record<string, unknown>
}

export interface AgentApplyPatchCall {
  id: string
  type: 'apply_patch_call'
  operation: {
    type: 'update_file'
    path: string
    diff: string
  }
}

export interface AgentRunTurnResponse {
  message: string
  reasoningSummary?: string
  phase: 'commentary' | 'final_answer'
  toolCalls: AgentToolCall[]
  applyPatchCalls: AgentApplyPatchCall[]
  final: boolean
  rawText?: string
  contextBudget?: AgentContextBudget
  stateVersion?: number
}

export type AgentStreamEvent =
  | { type: 'start'; runId?: string }
  | {
      type: 'reasoning_delta'
      delta: string
    }
  | {
      type: 'text_delta'
      delta: string
      phase: 'commentary'
    }
  | {
      type: 'tool_call'
      id: string
      name: PaperAgentTool
      input: Record<string, unknown>
    }
  | {
      type: 'apply_patch_call'
      id: string
      operation: AgentApplyPatchCall['operation']
    }
  | (AgentRunTurnResponse & { type: 'done' })
  | { type: 'cancelled' }
  | {
      type: 'error'
      message: string
      code?: string
      recoverability?: 'retryable' | 'agent_fixable' | 'fatal'
    }

export interface ApplyAgentOperationsResponse {
  applied: Array<{ operationId: string; entityId?: string }>
  skipped: Array<{ operationId: string; reason: string }>
  conflicts: Array<{ operationId: string; reason: string }>
}
