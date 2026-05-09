import { postJSON } from '@/infrastructure/fetch-json'
import type { AgentRunTurnResponse } from '../types/agent'

export interface AgentTurnMessage {
  role: 'system' | 'user' | 'assistant' | 'tool'
  content: string
  toolName?: string
  toolCallId?: string
}

export function runAgentTurn(
  projectId: string,
  body: {
    system: string
    messages: AgentTurnMessage[]
    aiConfig?: Record<string, unknown>
  }
) {
  return postJSON<AgentRunTurnResponse>(
    `/project/${projectId}/agent/run-turn`,
    { body }
  )
}
