export type AgentRunStatus =
  | 'idle'
  | 'running'
  | 'waiting_confirmation'
  | 'applying'
  | 'completed'
  | 'error'
  | 'cancelled'

export type AgentMessageKind =
  | 'text'
  | 'operations'
  | 'status'
  | 'error'

export type AgentOperationResource =
  | { kind: 'doc'; id: string; access: 'read' | 'write' }
  | { kind: 'file-tree'; access: 'read' | 'write' }
  | { kind: 'summary'; paragraphId: string; access: 'write' }
  | { kind: 'composer-block'; blockId: string; access: 'write' }

export interface AgentOperationBase {
  id: string
  dependsOn?: string[]
  resources: AgentOperationResource[]
  reviewDecision?: 'pending' | 'approved' | 'rejected'
  diffTarget?: {
    type: 'latex' | 'summary'
    absolutePath: string
  }
  diffLines?: Array<{
    kind: 'context' | 'added' | 'removed'
    content: string
  }>
  status?: 'proposed' | 'applying' | 'applied' | 'skipped' | 'conflict' | 'error'
  error?: string
}

export type AgentOperation =
  | (AgentOperationBase & {
      type: 'create-doc'
      path: string
      content: string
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
      expectedVersion?: number
      expectedHash?: string
    })

export interface AgentChatMessage {
  id: string
  role: 'user' | 'assistant' | 'system'
  kind: AgentMessageKind
  content?: string
  operations?: AgentOperation[]
  createdAt: string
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
    type: string
    title?: string
    summary?: string
    docId?: string
    path?: string
  }>
}

export interface ApplyAgentOperationsResponse {
  applied: Array<{ operationId: string; entityId?: string }>
  skipped: Array<{ operationId: string; reason: string }>
  conflicts: Array<{ operationId: string; reason: string }>
}
