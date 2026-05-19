import { postJSON } from '@/infrastructure/fetch-json'
import getMeta from '@/utils/meta'
import type {
  AgentContextBudget,
  AgentMode,
  AgentRuntimeSessionState,
  AgentRunTurnResponse,
  AgentStreamEvent,
} from '../types/agent'

export interface AgentTurnMessage {
  role: 'system' | 'user' | 'assistant' | 'tool'
  content: string
  phase?: 'commentary' | 'final_answer'
  toolName?: string
  toolCallId?: string
}

export function openAgentRuntimeSession(
  projectId: string,
  body: {
    sessionId: string
    clientInstanceId: string
    system: string
    messages?: AgentTurnMessage[]
    mode?: AgentMode
    contextBudget?: AgentContextBudget
  }
) {
  return postJSON<AgentRuntimeSessionState>(
    `/project/${projectId}/agent/session/open`,
    { body }
  )
}

export function heartbeatAgentRuntimeSession(
  projectId: string,
  body: {
    sessionId: string
    clientInstanceId: string
  }
) {
  return postJSON<AgentRuntimeSessionState>(
    `/project/${projectId}/agent/session/heartbeat`,
    { body }
  )
}

export function closeAgentRuntimeSession(
  projectId: string,
  body: {
    sessionId: string
    clientInstanceId: string
  }
) {
  return postJSON<AgentRuntimeSessionState | { closed: boolean }>(
    `/project/${projectId}/agent/session/close`,
    { body }
  )
}

export function runAgentTurn(
  projectId: string,
  body: {
    system: string
    messages: AgentTurnMessage[]
    mode?: AgentMode
    aiConfig?: Record<string, unknown>
  }
) {
  return postJSON<AgentRunTurnResponse>(
    `/project/${projectId}/agent/run-turn`,
    { body }
  )
}

function parseSseEvents(buffer: string) {
  const frames = buffer.split(/\n\n/)
  return {
    completeFrames: frames.slice(0, -1),
    remainingBuffer: frames[frames.length - 1] ?? '',
  }
}

function parseSseFrame(frame: string): AgentStreamEvent | null {
  const data = frame
    .split(/\n/)
    .filter(line => line.startsWith('data:'))
    .map(line => line.slice(5).trimStart())
    .join('\n')

  if (!data) {
    return null
  }

  return JSON.parse(data) as AgentStreamEvent
}

export async function runAgentTurnStream(
  projectId: string,
  body:
    | {
        system: string
        messages: AgentTurnMessage[]
        mode?: AgentMode
        aiConfig?: Record<string, unknown>
      }
    | {
        sessionId: string
        clientInstanceId: string
        stateVersion?: number
        messages: AgentTurnMessage[]
        mode?: AgentMode
        aiConfig?: Record<string, unknown>
      },
  onEvent: (event: AgentStreamEvent) => void | Promise<void>,
  signal?: AbortSignal
) {
  const response = await fetch(`/project/${projectId}/agent/run-turn-stream`, {
    method: 'POST',
    credentials: 'same-origin',
    signal,
    headers: {
      'Content-Type': 'application/json',
      'X-Csrf-Token': getMeta('ol-csrfToken'),
      Accept: 'text/event-stream',
    },
    body: JSON.stringify(body),
  })

  if (!response.ok) {
    let message = response.statusText || `Agent stream failed: ${response.status}`
    try {
      const body = await response.json()
      if (typeof body?.error === 'string') {
        message = body.error
      }
    } catch {
      // Keep the HTTP status message when the response is not JSON.
    }
    throw new Error(
      message
    )
  }

  if (!response.body) {
    throw new Error('Agent stream response did not include a body.')
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  while (true) {
    const { done, value } = await reader.read()
    if (done) {
      break
    }

    buffer += decoder.decode(value, { stream: true })
    const { completeFrames, remainingBuffer } = parseSseEvents(buffer)
    buffer = remainingBuffer

    for (const frame of completeFrames) {
      const event = parseSseFrame(frame)
      if (event) {
        await onEvent(event)
      }
    }
  }

  buffer += decoder.decode()
  if (buffer.trim()) {
    const event = parseSseFrame(buffer)
    if (event) {
      await onEvent(event)
    }
  }
}
