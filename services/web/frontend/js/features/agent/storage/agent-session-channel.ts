export const AGENT_SESSION_CHANNEL_NAME = 'overleaf-agent-sessions'
export const AGENT_SESSION_LOCK_HEARTBEAT_MS = 5000
export const AGENT_SESSION_LOCK_TTL_MS = 15000

export type AgentSessionChannelMessage =
  | {
      type: 'session-opened'
      projectId: string
      sessionId: string
      clientInstanceId: string
    }
  | {
      type: 'session-closed'
      projectId: string
      sessionId: string
      clientInstanceId: string
    }
  | {
      type: 'sync-request'
      projectId: string
      clientInstanceId: string
    }
  | {
      type: 'session-list-changed'
      projectId: string
      sessionId: string
      clientInstanceId: string
    }
  | {
      type: 'session-deleted'
      projectId: string
      sessionId: string
      clientInstanceId: string
    }

export type AgentSessionChannelOutgoingMessage =
  | {
      type: 'session-opened'
      sessionId: string
    }
  | {
      type: 'session-closed'
      sessionId: string
    }
  | {
      type: 'sync-request'
    }
  | {
      type: 'session-list-changed'
      sessionId: string
    }
  | {
      type: 'session-deleted'
      sessionId: string
    }
