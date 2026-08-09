import { postJSON } from '@/infrastructure/fetch-json'
import getMeta from '@/utils/meta'
import type {
  AgentContextBudget,
  AgentMessageContentPart,
  AgentMode,
  AgentRuntimeSessionState,
  AgentRunTurnResponse,
  AgentStreamEvent,
} from '../types/agent'
import { AgentRuntimeError } from '../runtime/agent-errors'
import { t } from 'i18next'

export type AgentTurnMessage =
  | {
      role: 'system' | 'user' | 'assistant'
      content: string | AgentMessageContentPart[]
      phase?: 'commentary' | 'final_answer'
    }
  | {
      role: 'assistant'
      content: Array<{
        type: 'tool-call'
        toolCallId: string
        toolName: string
        input: unknown
      }>
    }
  | {
      role: 'tool'
      content: Array<{
        type: 'tool-result'
        toolCallId: string
        toolName: string
        output: { type: 'text'; value: string }
      }>
    }

export interface AgentAiConfig {
  modelId?: string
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
    reset?: boolean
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
        aiConfig?: AgentAiConfig
        stripImageInputsAfterRun?: boolean
      }
    | {
        sessionId: string
        clientInstanceId: string
        stateVersion?: number
        messages: AgentTurnMessage[]
        mode?: AgentMode
        aiConfig?: AgentAiConfig
        stripImageInputsAfterRun?: boolean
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
    let message =
      response.statusText || `Agent stream failed: ${response.status}`
    let code: string | undefined
    try {
      const body = await response.json()
      if (typeof body?.error === 'string') {
        message = body.error
      }
      if (typeof body?.code === 'string') {
        code = body.code
      }
    } catch {
      // Keep the HTTP status message when the response is not JSON.
    }
    throw new AgentRuntimeError({
      errorType:
        response.status === 429 || response.status >= 500
          ? 'server_unavailable'
          : 'agent_stream_http_error',
      recoverability:
        response.status === 429 || response.status >= 500
          ? 'retryable'
          : 'fatal',
      message,
      code,
      statusCode: response.status,
    })
  }

  if (!response.body) {
    throw new AgentRuntimeError({
      errorType: 'agent_stream_missing_body',
      recoverability: 'retryable',
      message: t('agent_stream_missing_body'),
    })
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
