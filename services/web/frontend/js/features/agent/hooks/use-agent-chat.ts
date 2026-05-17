import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type {
  AgentChatMessage,
  AgentOperation,
  AgentRunStatus,
  AgentSession,
} from '../types/agent'
import { useAgentContext } from '../utils/build-agent-context'
import { runAgentTurn, type AgentTurnMessage } from '../operations/agent-ai-client'
import { useAgentTools } from '../runtime/use-agent-tools'
import { buildAgentSystemPrompt } from '../prompts/agent-prompts'
import { useAiConfig } from '@/features/schema-panel/hooks/use-ai-config'
import {
  deleteAgentSession,
  listAgentSessions,
  loadAgentMessages,
  saveAgentMessages,
  saveAgentSession,
} from '../storage/agent-session-store'

const MAX_AGENT_STEPS = 8
const MAX_CONTEXT_MESSAGES = 16

function createId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

function now() {
  return new Date().toISOString()
}

function toToolMessage(
  toolName: string,
  toolCallId: string,
  result: unknown
): AgentTurnMessage {
  return {
    role: 'tool',
    toolName,
    toolCallId,
    content:
      typeof result === 'string' ? result : JSON.stringify(result, null, 2),
  }
}

function getMessagePreview(message: AgentChatMessage) {
  if (message.content?.trim()) {
    return message.content.trim().replace(/\s+/g, ' ').slice(0, 160)
  }

  if (message.operations?.length) {
    return `${message.operations.length} project change${
      message.operations.length === 1 ? '' : 's'
    }`
  }

  return ''
}

function getSessionPreview(messages: AgentChatMessage[]) {
  if (messages.length === 0) {
    return ''
  }

  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index] as AgentChatMessage
    const preview = getMessagePreview(message)
    if (preview && message.kind !== 'status') {
      return preview
    }
  }

  return getMessagePreview(messages[messages.length - 1] as AgentChatMessage)
}

function getSessionTitle(content: string) {
  return content.trim().replace(/\s+/g, ' ').slice(0, 48) || 'New session'
}

function createSession(projectId: string): AgentSession {
  const createdAt = now()
  return {
    id: createId('session'),
    projectId,
    title: 'New session',
    createdAt,
    updatedAt: createdAt,
    messageCount: 0,
  }
}

function sortSessions(sessions: AgentSession[]) {
  return [...sessions].sort((left, right) =>
    right.updatedAt.localeCompare(left.updatedAt)
  )
}

function buildAgentTurnMessages(messages: AgentChatMessage[]) {
  return messages
    .filter(message => message.kind === 'text' && message.content?.trim())
    .slice(-MAX_CONTEXT_MESSAGES)
    .map<AgentTurnMessage>(message => ({
      role: message.role === 'system' ? 'user' : message.role,
      content: message.content ?? '',
    }))
}

export function useAgentChat() {
  const context = useAgentContext()
  const tools = useAgentTools()
  const aiConfig = useAiConfig()
  const [sessions, setSessionsState] = useState<AgentSession[]>([])
  const sessionsRef = useRef<AgentSession[]>([])
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null)
  const [messagesBySession, setMessagesBySession] = useState<
    Record<string, AgentChatMessage[]>
  >({})
  const [status, setStatus] = useState<AgentRunStatus>('idle')
  const [pendingOperations, setPendingOperations] = useState<AgentOperation[]>([])
  const [runId, setRunId] = useState(() => createId('run'))

  const messages = useMemo(
    () => (currentSessionId ? messagesBySession[currentSessionId] ?? [] : []),
    [currentSessionId, messagesBySession]
  )
  const currentSession = useMemo(
    () =>
      currentSessionId
        ? sessions.find(session => session.id === currentSessionId) ?? null
        : null,
    [currentSessionId, sessions]
  )

  useEffect(() => {
    let cancelled = false

    setCurrentSessionId(null)
    setMessagesBySession({})
    setStatus('idle')
    setPendingOperations([])

    listAgentSessions(context.projectId).then(projectSessions => {
      if (!cancelled) {
        sessionsRef.current = projectSessions
        setSessionsState(projectSessions)
      }
    })

    return () => {
      cancelled = true
    }
  }, [context.projectId])

  const setSessions = useCallback((nextSessions: AgentSession[]) => {
    sessionsRef.current = nextSessions
    setSessionsState(nextSessions)
  }, [])

  const upsertSession = useCallback(
    (session: AgentSession) => {
      const nextSessions = sortSessions([
        session,
        ...sessionsRef.current.filter(item => item.id !== session.id),
      ])
      setSessions(nextSessions)
      return saveAgentSession(session)
    },
    [setSessions]
  )

  const updateSessionAfterMessages = useCallback(
    async (sessionId: string, addedMessages: AgentChatMessage[]) => {
      if (addedMessages.length === 0) {
        return
      }

      const firstMessage = addedMessages[0] as AgentChatMessage
      const lastMessage = addedMessages[
        addedMessages.length - 1
      ] as AgentChatMessage
      const session = sessionsRef.current.find(item => item.id === sessionId)
      if (!session) {
        return
      }

      const nextSession: AgentSession = {
        ...session,
        title:
          session.messageCount === 0 && firstMessage.role === 'user'
            ? getSessionTitle(firstMessage.content ?? '')
            : session.title,
        updatedAt: lastMessage.createdAt,
        lastMessagePreview: getSessionPreview(addedMessages),
        messageCount: session.messageCount + addedMessages.length,
      }
      setSessions(
        sortSessions([
          nextSession,
          ...sessionsRef.current.filter(item => item.id !== sessionId),
        ])
      )
      await saveAgentSession(nextSession)
    },
    [setSessions]
  )

  const appendSessionMessages = useCallback(
    async (sessionId: string, nextMessages: AgentChatMessage[]) => {
      setMessagesBySession(previous => ({
        ...previous,
        [sessionId]: [...(previous[sessionId] ?? []), ...nextMessages],
      }))
      await saveAgentMessages(sessionId, nextMessages)
      await updateSessionAfterMessages(sessionId, nextMessages)
    },
    [updateSessionAfterMessages]
  )

  const createNewSession = useCallback(async () => {
    const session = createSession(context.projectId)
    await upsertSession(session)
    setMessagesBySession(previous => ({
      ...previous,
      [session.id]: [],
    }))
    setCurrentSessionId(session.id)
    setStatus('idle')
    setPendingOperations([])
    return session.id
  }, [context.projectId, upsertSession])

  const selectSession = useCallback(
    async (sessionId: string) => {
      setCurrentSessionId(sessionId)
      setStatus('idle')
      setPendingOperations([])

      if (messagesBySession[sessionId]) {
        return
      }

      const loadedMessages = await loadAgentMessages(sessionId)
      setMessagesBySession(previous => ({
        ...previous,
        [sessionId]: loadedMessages,
      }))
    },
    [messagesBySession]
  )

  const showSessionList = useCallback(() => {
    if (currentSession?.messageCount === 0) {
      const sessionId = currentSession.id
      const nextSessions = sessionsRef.current.filter(
        session => session.id !== sessionId
      )
      setSessions(nextSessions)
      setMessagesBySession(previous => {
        const { [sessionId]: _removedSession, ...remaining } = previous
        return remaining
      })
      void deleteAgentSession(sessionId)
    }

    setCurrentSessionId(null)
    setStatus('idle')
    setPendingOperations([])
  }, [currentSession, setSessions])

  const deleteSession = useCallback(
    (sessionId: string) => {
      const nextSessions = sessionsRef.current.filter(
        session => session.id !== sessionId
      )
      setSessions(nextSessions)
      setMessagesBySession(previous => {
        const { [sessionId]: _removedSession, ...remaining } = previous
        return remaining
      })

      if (currentSessionId === sessionId) {
        setCurrentSessionId(null)
        setStatus('idle')
        setPendingOperations([])
      }

      void deleteAgentSession(sessionId)
    },
    [currentSessionId, setSessions]
  )

  const sendMessage = useCallback(
    async (content: string) => {
      const trimmed = content.trim()
      if (!trimmed || status === 'running' || status === 'applying') {
        return
      }

      const sessionId = currentSessionId ?? (await createNewSession())
      const userMessage: AgentChatMessage = {
        id: createId('msg'),
        role: 'user',
        kind: 'text',
        content: trimmed,
        createdAt: now(),
      }
      const statusMessage: AgentChatMessage = {
        id: createId('msg'),
        role: 'assistant',
        kind: 'status',
        content: 'Building project skeleton and running browser tools.',
        createdAt: now(),
      }
      const nextRunId = createId('run')
      const appliedPatchCallIds = new Set<string>()
      const activeMessages = [
        ...(messagesBySession[sessionId] ?? []),
        userMessage,
      ]
      const nextMessages = buildAgentTurnMessages(activeMessages)
      const appliedOperations: AgentOperation[] = []

      setRunId(nextRunId)
      setStatus('running')
      setPendingOperations([])
      await appendSessionMessages(sessionId, [userMessage, statusMessage])

      try {
        for (let step = 0; step < MAX_AGENT_STEPS; step += 1) {
          const operationCountBeforeStep = appliedOperations.length
          let stepHadFailedToolResult = false
          const response = await runAgentTurn(context.projectId, {
            system: buildAgentSystemPrompt(context),
            messages: nextMessages,
            aiConfig: {
              model: aiConfig.model,
              baseUrl: aiConfig.baseUrl,
              apiKey: aiConfig.apiKey ?? undefined,
            },
          })

          if (response.message) {
            const assistantMessage: AgentChatMessage = {
              id: createId('msg'),
              role: 'assistant',
              kind: 'text',
              content: response.message,
              createdAt: now(),
            }
            await appendSessionMessages(sessionId, [assistantMessage])
            nextMessages.push({
              role: 'assistant',
              content: response.message,
            })
          }

          for (const toolCall of response.toolCalls ?? []) {
            const result = await tools.runToolCall(toolCall)
            const operation =
              result &&
              typeof result === 'object' &&
              'operation' in result
                ? (result.operation as AgentOperation)
                : null
            if (operation) {
              appliedOperations.push(operation)
            }
            nextMessages.push(toToolMessage(toolCall.name, toolCall.id, result))
          }

          for (const patchCall of response.applyPatchCalls ?? []) {
            if (appliedPatchCallIds.has(patchCall.id)) {
              continue
            }
            appliedPatchCallIds.add(patchCall.id)
            try {
              const operation = await tools.applyPatchCall(patchCall)
              appliedOperations.push(operation)
              nextMessages.push(
                toToolMessage('apply_patch', patchCall.id, {
                  status: 'completed',
                  operation,
                })
              )
            } catch (error) {
              stepHadFailedToolResult = true
              nextMessages.push(
                toToolMessage('apply_patch', patchCall.id, {
                  status: 'failed',
                  output:
                    error instanceof Error
                      ? error.message
                      : 'Patch could not be applied.',
                })
              )
            }
          }

          const stepOperations = appliedOperations.slice(operationCountBeforeStep)
          if (stepOperations.length) {
            await appendSessionMessages(sessionId, [
              {
                id: createId('msg'),
                role: 'assistant',
                kind: 'operations',
                operations: stepOperations,
                createdAt: now(),
              },
            ])
          }

          if (
            !stepHadFailedToolResult &&
            (response.final ||
              (!response.toolCalls?.length && !response.applyPatchCalls?.length))
          ) {
            setPendingOperations(appliedOperations)
            setStatus('completed')
            return
          }
        }

        throw new Error('Agent stopped after reaching the step limit.')
      } catch (error) {
        await appendSessionMessages(sessionId, [
          {
            id: createId('msg'),
            role: 'system',
            kind: 'error',
            content:
              error instanceof Error ? error.message : 'Agent run failed.',
            createdAt: now(),
          },
        ])
        setPendingOperations(appliedOperations)
        setStatus('error')
      }
    },
    [
      aiConfig,
      appendSessionMessages,
      context,
      createNewSession,
      currentSessionId,
      messagesBySession,
      status,
      tools,
    ]
  )

  const applyPendingOperations = useCallback(async () => {
    if (!currentSessionId) {
      return
    }

    await appendSessionMessages(currentSessionId, [
      {
        id: createId('msg'),
        role: 'system',
        kind: 'status',
        content: 'Agent changes were already applied in the browser.',
        createdAt: now(),
      },
    ])
    setPendingOperations([])
    setStatus('completed')
  }, [appendSessionMessages, currentSessionId])

  const reviewOperation = useCallback(
    async (operationId: string, reviewDecision: 'approved' | 'rejected') => {
      const operation = pendingOperations.find(item => item.id === operationId)
      if (!operation || reviewDecision !== 'rejected' || !operation.rollback) {
        return
      }

      try {
        await tools.rollbackOperation(operation.rollback)
        setPendingOperations(prev =>
          prev.map(item =>
            item.id === operationId
              ? { ...item, reviewDecision, status: 'skipped' }
              : item
          )
        )

        if (currentSessionId) {
          const nextMessages = (messagesBySession[currentSessionId] ?? []).map(
            message =>
              message.operations?.some(item => item.id === operationId)
                ? {
                    ...message,
                    operations: message.operations.map(item =>
                      item.id === operationId
                        ? {
                            ...item,
                            reviewDecision,
                            status: 'skipped' as const,
                          }
                        : item
                    ),
                  }
                : message
          )
          setMessagesBySession(previous => ({
            ...previous,
            [currentSessionId]: nextMessages,
          }))
          await saveAgentMessages(currentSessionId, nextMessages)
        }
      } catch (error) {
        if (!currentSessionId) {
          return
        }

        await appendSessionMessages(currentSessionId, [
          {
            id: createId('msg'),
            role: 'system',
            kind: 'error',
            content:
              error instanceof Error
                ? error.message
                : 'Rollback failed because the document changed.',
            createdAt: now(),
          },
        ])
      }
    },
    [
      appendSessionMessages,
      currentSessionId,
      messagesBySession,
      pendingOperations,
      tools,
    ]
  )

  const cancelRun = useCallback(async () => {
    if (!currentSessionId) {
      return
    }

    setStatus('cancelled')
    setPendingOperations([])
    await appendSessionMessages(currentSessionId, [
      {
        id: createId('msg'),
        role: 'system',
        kind: 'status',
        content: 'Agent run cancelled.',
        createdAt: now(),
      },
    ])
  }, [appendSessionMessages, currentSessionId])

  return {
    sessions,
    currentSession,
    currentSessionId,
    messages,
    status,
    pendingOperations,
    runId,
    createNewSession,
    deleteSession,
    selectSession,
    showSessionList,
    sendMessage,
    applyPendingOperations,
    cancelRun,
    reviewOperation,
  }
}
