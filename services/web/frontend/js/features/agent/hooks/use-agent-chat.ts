import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type {
  AgentChatMessage,
  AgentContextBudget,
  AgentMode,
  AgentOperation,
  AgentPermissionMode,
  AgentRunStatus,
  AgentRuntimeSessionState,
  AgentSession,
  AgentToolActivity,
  PaperAgentTool,
} from '../types/agent'
import { useAgentContext } from '../utils/build-agent-context'
import {
  closeAgentRuntimeSession,
  heartbeatAgentRuntimeSession,
  openAgentRuntimeSession,
  runAgentTurnStream,
  type AgentTurnMessage,
} from '../operations/agent-ai-client'
import { useAgentTools } from '../runtime/use-agent-tools'
import { buildAgentSystemPrompt } from '../prompts/agent-prompts'
import { useAiConfig } from '@/features/schema-panel/hooks/use-ai-config'
import {
  deleteAgentSession,
  listAgentSessions,
  loadAgentMessages,
  replaceAgentMessages,
  saveAgentMessages,
  saveAgentSession,
} from '../storage/agent-session-store'

const MAX_AGENT_STEPS = 8
const AGENT_CLIENT_INSTANCE_ID_KEY = 'agent-client-instance-id'
const AGENT_DEBUG_PREFIX = '[agent-debug]'

function agentDebug(message: string, details?: Record<string, unknown>) {
  console.debug(AGENT_DEBUG_PREFIX, message, details ?? {})
}

function agentError(message: string, error: unknown) {
  console.error(AGENT_DEBUG_PREFIX, message, error)
}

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

function cloneMessagesForFork(messages: AgentChatMessage[]) {
  return messages.map(message => ({
    ...message,
    id: createId('msg'),
  }))
}

function sortSessions(sessions: AgentSession[]) {
  return [...sessions].sort((left, right) =>
    right.updatedAt.localeCompare(left.updatedAt)
  )
}

function buildAgentTurnMessages(messages: AgentChatMessage[]) {
  return messages
    .filter((message) => message.kind === 'text' && message.content?.trim())
    .map<AgentTurnMessage>((message) => ({
      role: message.role === 'system' ? 'user' : message.role,
      content: message.content ?? '',
      phase:
        message.role === 'assistant'
          ? (message.phase ?? 'final_answer')
          : undefined,
    }))
}

function getClientInstanceId() {
  const existing = window.sessionStorage.getItem(AGENT_CLIENT_INSTANCE_ID_KEY)
  if (existing) {
    return existing
  }

  const id = createId('client')
  window.sessionStorage.setItem(AGENT_CLIENT_INSTANCE_ID_KEY, id)
  return id
}

function resolveExpiredPendingDiffs(messages: AgentChatMessage[]) {
  let changed = false
  const nextMessages = messages.map((message) => {
    if (!message.operations?.length) {
      return message
    }

    const operations = message.operations.map((operation) => {
      if ((operation.reviewDecision ?? 'pending') !== 'pending') {
        return operation
      }

      changed = true
      return {
        ...operation,
        reviewDecision: 'approved' as const,
        status: 'applied' as const,
      }
    })

    return {
      ...message,
      operations,
    }
  })

  return {
    changed,
    messages: nextMessages,
  }
}

function upsertToolActivity(
  activities: AgentToolActivity[] | undefined,
  activity: AgentToolActivity
) {
  const previous = activities ?? []
  const index = previous.findIndex((item) => item.id === activity.id)
  if (index === -1) {
    return [...previous, activity]
  }

  return previous.map((item) => (item.id === activity.id ? activity : item))
}

function completeToolActivity(
  activities: AgentToolActivity[] | undefined,
  id: string,
  status: Exclude<AgentToolActivity['status'], 'running'> = 'completed'
) {
  return (activities ?? []).map((activity) =>
    activity.id === id ? { ...activity, status } : activity
  )
}

function settleRunningToolActivities(
  messages: AgentChatMessage[],
  status: Exclude<AgentToolActivity['status'], 'running'>
) {
  let changed = false
  const nextMessages = messages.map((message) => {
    if (
      !message.toolActivities?.some(activity => activity.status === 'running')
    ) {
      return message
    }

    changed = true
    return {
      ...message,
      toolActivities: message.toolActivities.map(activity =>
        activity.status === 'running' ? { ...activity, status } : activity
      ),
    }
  })

  return { changed, messages: nextMessages }
}

type StreamedTurnResponse = {
  message: string
  phase?: 'commentary' | 'final_answer'
  messages: AgentTurnMessage[]
  toolStatusMessageIds: Map<string, string>
  toolCalls: Array<{
    id: string
    name: PaperAgentTool
    input: Record<string, unknown>
  }>
  applyPatchCalls: Array<{
    id: string
    type: 'apply_patch_call'
    operation: {
      type: 'update_file'
      path: string
      diff: string
    }
  }>
  final: boolean
}

type AgentRunContinuation = {
  sessionId: string
  recordReview: (
    operationId: string,
    reviewDecision: 'approved' | 'rejected',
    status: NonNullable<AgentOperation['status']>
  ) => void
  resume: () => Promise<void>
}

export function useAgentChat() {
  const context = useAgentContext()
  const contextRef = useRef(context)
  const aiConfig = useAiConfig()
  const [sessions, setSessionsState] = useState<AgentSession[]>([])
  const sessionsRef = useRef<AgentSession[]>([])
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null)
  const [messagesBySession, setMessagesBySession] = useState<
    Record<string, AgentChatMessage[]>
  >({})
  const messagesBySessionRef = useRef<Record<string, AgentChatMessage[]>>({})
  const [status, setStatus] = useState<AgentRunStatus>('idle')
  const [permissionMode, setPermissionMode] =
    useState<AgentPermissionMode>('autonomous')
  const [agentMode, setAgentMode] = useState<AgentMode>('writer')
  const tools = useAgentTools(agentMode)
  const [pendingOperations, setPendingOperations] = useState<AgentOperation[]>(
    []
  )
  const [runId, setRunId] = useState(() => createId('run'))
  const [runtimeSession, setRuntimeSession] =
    useState<AgentRuntimeSessionState | null>(null)
  const runtimeSessionRef = useRef<AgentRuntimeSessionState | null>(null)
  const clientInstanceIdRef = useRef<string | null>(null)
  const abortControllerRef = useRef<AbortController | null>(null)
  const continuationRef = useRef<AgentRunContinuation | null>(null)

  if (!clientInstanceIdRef.current) {
    clientInstanceIdRef.current = getClientInstanceId()
  }
  contextRef.current = context

  const setRuntimeSessionState = useCallback(
    (state: AgentRuntimeSessionState | null) => {
      runtimeSessionRef.current = state
      setRuntimeSession(state)
    },
    []
  )

  const setMessagesBySessionState = useCallback(
    (
      update: (
        previous: Record<string, AgentChatMessage[]>
      ) => Record<string, AgentChatMessage[]>
    ) => {
      const nextMessagesBySession = update(messagesBySessionRef.current)
      messagesBySessionRef.current = nextMessagesBySession
      setMessagesBySession(nextMessagesBySession)
      return nextMessagesBySession
    },
    []
  )

  const messages = useMemo(
    () => (currentSessionId ? (messagesBySession[currentSessionId] ?? []) : []),
    [currentSessionId, messagesBySession]
  )
  const currentSession = useMemo(
    () =>
      currentSessionId
        ? (sessions.find((session) => session.id === currentSessionId) ?? null)
        : null,
    [currentSessionId, sessions]
  )

  useEffect(() => {
    if (!currentSessionId || !clientInstanceIdRef.current) {
      setRuntimeSessionState(null)
      return
    }

    let cancelled = false
    const clientInstanceId = clientInstanceIdRef.current
    const projectId = context.projectId
    const openRuntimeSession = async () => {
      const latestContext = contextRef.current
      const state = await openAgentRuntimeSession(projectId, {
        sessionId: currentSessionId,
        clientInstanceId,
        system: buildAgentSystemPrompt(latestContext, agentMode),
        messages: buildAgentTurnMessages(
          messagesBySessionRef.current[currentSessionId] ?? []
        ),
        mode: agentMode,
        contextBudget: sessionsRef.current.find(
          (session) => session.id === currentSessionId
        )?.contextBudget,
      })
      if (!cancelled) {
        setRuntimeSessionState({
          ...state,
          contextBudget:
            state.contextBudget ??
            sessionsRef.current.find(
              (session) => session.id === currentSessionId
            )?.contextBudget,
        })
      }
    }

    void openRuntimeSession().catch(() => {
      if (!cancelled) {
        setRuntimeSessionState(null)
      }
    })

    const interval = window.setInterval(() => {
      void heartbeatAgentRuntimeSession(projectId, {
        sessionId: currentSessionId,
        clientInstanceId,
      })
        .then((state) => {
          if (!cancelled) {
            setRuntimeSessionState(state)
          }
        })
        .catch(() => {
          if (!cancelled) {
            setRuntimeSessionState(null)
          }
        })
    }, 30000)

    return () => {
      cancelled = true
      window.clearInterval(interval)
      void closeAgentRuntimeSession(projectId, {
        sessionId: currentSessionId,
        clientInstanceId,
      })
    }
  }, [agentMode, context.projectId, currentSessionId, setRuntimeSessionState])

  useEffect(() => {
    let cancelled = false

    setCurrentSessionId(null)
    setMessagesBySessionState(() => ({}))
    setStatus('idle')
    setPendingOperations([])

    listAgentSessions(context.projectId).then((projectSessions) => {
      if (!cancelled) {
        sessionsRef.current = projectSessions
        setSessionsState(projectSessions)
      }
    })

    return () => {
      cancelled = true
    }
  }, [context.projectId, setMessagesBySessionState])

  const setSessions = useCallback((nextSessions: AgentSession[]) => {
    sessionsRef.current = nextSessions
    setSessionsState(nextSessions)
  }, [])

  const updateSessionContextBudget = useCallback(
    async (sessionId: string, contextBudget: AgentContextBudget) => {
      const session = sessionsRef.current.find((item) => item.id === sessionId)
      if (!session) {
        return
      }

      const nextSession = {
        ...session,
        contextBudget,
      }
      setSessions(
        sortSessions([
          nextSession,
          ...sessionsRef.current.filter((item) => item.id !== sessionId),
        ])
      )
      await saveAgentSession(nextSession)
    },
    [setSessions]
  )

  const upsertSession = useCallback(
    (session: AgentSession) => {
      const nextSessions = sortSessions([
        session,
        ...sessionsRef.current.filter((item) => item.id !== session.id),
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
      const session = sessionsRef.current.find((item) => item.id === sessionId)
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
          ...sessionsRef.current.filter((item) => item.id !== sessionId),
        ])
      )
      await saveAgentSession(nextSession)
    },
    [setSessions]
  )

  const appendSessionMessages = useCallback(
    async (sessionId: string, nextMessages: AgentChatMessage[]) => {
      setMessagesBySessionState((previous) => ({
        ...previous,
        [sessionId]: [...(previous[sessionId] ?? []), ...nextMessages],
      }))
      await saveAgentMessages(sessionId, nextMessages)
      await updateSessionAfterMessages(sessionId, nextMessages)
    },
    [setMessagesBySessionState, updateSessionAfterMessages]
  )

  const replaceSessionMessages = useCallback(
    async (sessionId: string, nextMessages: AgentChatMessage[]) => {
      setMessagesBySessionState((previous) => ({
        ...previous,
        [sessionId]: nextMessages,
      }))
      await replaceAgentMessages(sessionId, nextMessages)

      const session = sessionsRef.current.find((item) => item.id === sessionId)
      if (!session) {
        return
      }

      const lastMessage = nextMessages[nextMessages.length - 1]
      const firstUserMessage = nextMessages.find(
        (message) => message.role === 'user' && message.content?.trim()
      )
      const nextSession: AgentSession = {
        ...session,
        title: firstUserMessage
          ? getSessionTitle(firstUserMessage.content ?? '')
          : session.title,
        updatedAt: lastMessage?.createdAt ?? now(),
        lastMessagePreview: getSessionPreview(nextMessages),
        messageCount: nextMessages.length,
      }
      setSessions(
        sortSessions([
          nextSession,
          ...sessionsRef.current.filter((item) => item.id !== sessionId),
        ])
      )
      await saveAgentSession(nextSession)
    },
    [setMessagesBySessionState, setSessions]
  )

  const updateSessionMessage = useCallback(
    async (
      sessionId: string,
      messageId: string,
      update: (message: AgentChatMessage) => AgentChatMessage,
      options: { persist?: boolean } = {}
    ) => {
      const nextMessagesBySession = setMessagesBySessionState((previous) => ({
        ...previous,
        [sessionId]: (previous[sessionId] ?? []).map((message) =>
          message.id === messageId ? update(message) : message
        ),
      }))
      const nextMessages = nextMessagesBySession[sessionId] ?? []

      if (options.persist !== false && nextMessages.length) {
        await saveAgentMessages(sessionId, nextMessages)
      }
    },
    [setMessagesBySessionState]
  )

  const settleSessionRunningToolActivities = useCallback(
    async (
      sessionId: string,
      status: Exclude<AgentToolActivity['status'], 'running'>
    ) => {
      const nextMessagesBySession = setMessagesBySessionState((previous) => {
        const result = settleRunningToolActivities(
          previous[sessionId] ?? [],
          status
        )

        if (!result.changed) {
          return previous
        }

        return {
          ...previous,
          [sessionId]: result.messages,
        }
      })

      const nextMessages = nextMessagesBySession[sessionId] ?? []
      if (nextMessages.length) {
        await saveAgentMessages(sessionId, nextMessages)
      }
    },
    [setMessagesBySessionState]
  )

  const flushSessionMessages = useCallback(async (sessionId: string) => {
    const messages = messagesBySessionRef.current[sessionId] ?? []
    if (messages.length) {
      await saveAgentMessages(sessionId, messages)
    }
  }, [])

  const createNewSession = useCallback(async () => {
    const session = createSession(context.projectId)
    await upsertSession(session)
    setMessagesBySessionState((previous) => ({
      ...previous,
      [session.id]: [],
    }))
    setCurrentSessionId(session.id)
    setStatus('idle')
    setPendingOperations([])
    return session.id
  }, [context.projectId, setMessagesBySessionState, upsertSession])

  const forkSessionThroughMessage = useCallback(
    async (messageId: string) => {
      const sourceSessionId = currentSessionId
      if (!sourceSessionId) {
        return null
      }

      const sourceMessages = messagesBySessionRef.current[sourceSessionId] ?? []
      const messageIndex = sourceMessages.findIndex(
        message => message.id === messageId
      )
      if (messageIndex === -1) {
        return null
      }

      const forkedMessages = cloneMessagesForFork(
        sourceMessages.slice(0, messageIndex + 1)
      )
      const session = createSession(context.projectId)
      const firstUserMessage = forkedMessages.find(
        message => message.role === 'user' && message.content?.trim()
      )
      const forkedSession: AgentSession = {
        ...session,
        title: firstUserMessage
          ? getSessionTitle(firstUserMessage.content ?? '')
          : session.title,
        updatedAt: session.createdAt,
        lastMessagePreview: getSessionPreview(forkedMessages),
        messageCount: forkedMessages.length,
      }

      await upsertSession(forkedSession)
      setMessagesBySessionState(previous => ({
        ...previous,
        [forkedSession.id]: forkedMessages,
      }))
      await saveAgentMessages(forkedSession.id, forkedMessages)
      setCurrentSessionId(forkedSession.id)
      setStatus('idle')
      setPendingOperations([])
      return forkedSession.id
    },
    [
      context.projectId,
      currentSessionId,
      setMessagesBySessionState,
      upsertSession,
    ]
  )

  const selectSession = useCallback(
    async (sessionId: string) => {
      setStatus('idle')
      setPendingOperations([])

      const existingMessages = messagesBySession[sessionId]
      if (existingMessages) {
        const resolved = resolveExpiredPendingDiffs(existingMessages)
        if (resolved.changed) {
          setMessagesBySessionState((previous) => ({
            ...previous,
            [sessionId]: resolved.messages,
          }))
          await saveAgentMessages(sessionId, resolved.messages)
        }
        setCurrentSessionId(sessionId)
        return
      }

      const loadedMessages = resolveExpiredPendingDiffs(
        await loadAgentMessages(sessionId)
      )
      setMessagesBySessionState((previous) => ({
        ...previous,
        [sessionId]: loadedMessages.messages,
      }))
      if (loadedMessages.changed) {
        await saveAgentMessages(sessionId, loadedMessages.messages)
      }
      setCurrentSessionId(sessionId)
    },
    [messagesBySession, setMessagesBySessionState]
  )

  const showSessionList = useCallback(() => {
    if (currentSession?.messageCount === 0) {
      const sessionId = currentSession.id
      const nextSessions = sessionsRef.current.filter(
        (session) => session.id !== sessionId
      )
      setSessions(nextSessions)
      setMessagesBySessionState((previous) => {
        const { [sessionId]: _removedSession, ...remaining } = previous
        return remaining
      })
      void deleteAgentSession(sessionId)
    }

    setCurrentSessionId(null)
    setStatus('idle')
    setPendingOperations([])
  }, [currentSession, setMessagesBySessionState, setSessions])

  const deleteSession = useCallback(
    (sessionId: string) => {
      const nextSessions = sessionsRef.current.filter(
        (session) => session.id !== sessionId
      )
      setSessions(nextSessions)
      setMessagesBySessionState((previous) => {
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
    async (
      content: string,
      options: { historyMessages?: AgentChatMessage[] } = {}
    ) => {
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
      const nextRunId = createId('run')
      let abortController = new AbortController()
      const appliedPatchCallIds = new Set<string>()
      const nextMessages = buildAgentTurnMessages([userMessage])
      const appliedOperations: AgentOperation[] = []

      agentDebug('sendMessage started', {
        sessionId,
        runId: nextRunId,
        mode: agentMode,
        permissionMode,
      })
      setRunId(nextRunId)
      setStatus('running')
      abortControllerRef.current = abortController
      continuationRef.current = null
      setPendingOperations([])
      tools.beginSyncSettlement()
      try {
        if (options.historyMessages) {
          await replaceSessionMessages(sessionId, [
            ...options.historyMessages,
            userMessage,
          ])

          const clientInstanceId = clientInstanceIdRef.current
          if (clientInstanceId) {
            const runtimeState = await openAgentRuntimeSession(
              context.projectId,
              {
                sessionId,
                clientInstanceId,
                system: buildAgentSystemPrompt(contextRef.current, agentMode),
                messages: buildAgentTurnMessages(options.historyMessages),
                mode: agentMode,
                contextBudget: sessionsRef.current.find(
                  (session) => session.id === sessionId
                )?.contextBudget,
              }
            )
            setRuntimeSessionState(runtimeState)
          }
        } else {
          await appendSessionMessages(sessionId, [userMessage])
        }

        const runLoop = async (startStep: number): Promise<void> => {
          for (let step = startStep; step < MAX_AGENT_STEPS; step += 1) {
            agentDebug('runLoop step started', {
              sessionId,
              step,
              nextMessageCount: nextMessages.length,
              runtimeStateVersion: runtimeSessionRef.current?.stateVersion,
            })
            const operationCountBeforeStep = appliedOperations.length
            let stepHadFailedToolResult = false
            let response: StreamedTurnResponse = {
              message: '',
              messages: [],
              toolStatusMessageIds: new Map(),
              toolCalls: [],
              applyPatchCalls: [],
              final: false,
            }

            const runStreamingTurn =
              async (): Promise<StreamedTurnResponse> => {
                const streamedToolCalls: StreamedTurnResponse['toolCalls'] = []
                const streamedApplyPatchCalls: StreamedTurnResponse['applyPatchCalls'] =
                  []
                const streamedMessages: AgentTurnMessage[] = []
                let streamedMessage = ''
                let streamedMessageId: string | null = null
                let streamedPhase: StreamedTurnResponse['phase'] = undefined
                let suppressStreamedText = false
                const toolStatusMessageIds = new Map<string, string>()
                let doneResponse: StreamedTurnResponse | null = null

                agentDebug('streaming turn request started', {
                  sessionId,
                  step,
                  nextMessageCount: nextMessages.length,
                  stateVersion: runtimeSessionRef.current?.stateVersion,
                })
                const startStreamedTextMessage = async (
                  phase: NonNullable<StreamedTurnResponse['phase']>
                ) => {
                  if (streamedMessage) {
                    streamedMessages.push({
                      role: 'assistant',
                      content: streamedMessage,
                      phase: streamedPhase ?? phase,
                    })
                  }
                  streamedMessage = ''
                  streamedPhase = phase
                  streamedMessageId = createId('msg')
                  await appendSessionMessages(sessionId, [
                    {
                      id: streamedMessageId,
                      role: 'assistant',
                      kind: 'text',
                      content: '',
                      phase,
                      createdAt: now(),
                    },
                  ])
                }

                const appendStreamedText = async (
                  phase: NonNullable<StreamedTurnResponse['phase']>,
                  delta: string
                ) => {
                  if (!streamedMessageId || streamedPhase !== phase) {
                    await startStreamedTextMessage(phase)
                  }

                  streamedMessage += delta
                  await updateSessionMessage(
                    sessionId,
                    streamedMessageId as string,
                    (message) => ({
                      ...message,
                      content: streamedMessage,
                    }),
                    { persist: false }
                  )
                }

                const appendToolStatusMessage = async (
                  activity: AgentToolActivity
                ) => {
                  const messageId = createId('msg')
                  toolStatusMessageIds.set(activity.id, messageId)
                  await appendSessionMessages(sessionId, [
                    {
                      id: messageId,
                      role: 'assistant',
                      kind: 'status',
                      content: '',
                      toolActivities: [activity],
                      createdAt: now(),
                    },
                  ])
                }

                await runAgentTurnStream(
                  context.projectId,
                  {
                    sessionId,
                    clientInstanceId: clientInstanceIdRef.current as string,
                    stateVersion: runtimeSessionRef.current?.stateVersion,
                    messages: nextMessages,
                    mode: agentMode,
                    aiConfig: {
                      model: aiConfig.model,
                      baseUrl: aiConfig.baseUrl,
                      apiKey: aiConfig.apiKey ?? undefined,
                    },
                  },
                  async (event) => {
                    if (event.type !== 'text_delta') {
                      agentDebug('stream event received', {
                        sessionId,
                        step,
                        type: event.type,
                        id: 'id' in event ? event.id : undefined,
                        name: 'name' in event ? event.name : undefined,
                        stateVersion:
                          event.type === 'done'
                            ? event.stateVersion
                            : undefined,
                      })
                    }
                    if (event.type === 'text_delta') {
                      if (suppressStreamedText) {
                        return
                      }
                      const phase = event.phase ?? streamedPhase ?? 'commentary'
                      await appendStreamedText(phase, event.delta)
                      return
                    }

                    if (event.type === 'tool_call') {
                      streamedToolCalls.push({
                        id: event.id,
                        name: event.name,
                        input: event.input,
                      })
                      await appendToolStatusMessage({
                        id: event.id,
                        name: event.name,
                        input: event.input,
                        status: 'running',
                      })
                      return
                    }

                    if (event.type === 'apply_patch_call') {
                      if (permissionMode === 'interactive') {
                        suppressStreamedText = true
                      }
                      streamedApplyPatchCalls.push({
                        id: event.id,
                        type: 'apply_patch_call',
                        operation: event.operation,
                      })
                      await appendToolStatusMessage({
                        id: event.id,
                        name: 'apply_patch',
                        input: {
                          path: event.operation.path,
                        },
                        status: 'running',
                      })
                      return
                    }

                    if (event.type === 'done') {
                      doneResponse = event
                      if (event.stateVersion) {
                        if (event.contextBudget) {
                          await updateSessionContextBudget(
                            sessionId,
                            event.contextBudget
                          )
                        }
                        setRuntimeSessionState({
                          sessionId,
                          stateVersion: event.stateVersion,
                          ownerClientId:
                            runtimeSessionRef.current?.ownerClientId,
                          isOwner: runtimeSessionRef.current?.isOwner ?? true,
                          contextBudget:
                            event.contextBudget ??
                            runtimeSessionRef.current?.contextBudget,
                        })
                      }
                      return
                    }

                    if (event.type === 'error') {
                      throw new Error(event.message)
                    }

                    if (event.type === 'cancelled') {
                      throw new DOMException(
                        'Agent run cancelled.',
                        'AbortError'
                      )
                    }
                  },
                  abortController.signal
                )

                agentDebug('streaming turn request finished', {
                  sessionId,
                  step,
                  hasDoneResponse: doneResponse !== null,
                  streamedToolCallCount: streamedToolCalls.length,
                  streamedApplyPatchCallCount: streamedApplyPatchCalls.length,
                  streamedMessageLength: streamedMessage.length,
                })
                return {
                  message: doneResponse?.message ?? streamedMessage,
                  phase: doneResponse?.phase ?? streamedPhase,
                  messages: [
                    ...streamedMessages,
                    ...(streamedMessage
                      ? [
                          {
                            role: 'assistant' as const,
                            content: streamedMessage,
                            phase: streamedPhase,
                          },
                        ]
                      : []),
                  ],
                  toolStatusMessageIds,
                  toolCalls: doneResponse?.toolCalls?.length
                    ? doneResponse.toolCalls
                    : streamedToolCalls,
                  applyPatchCalls: doneResponse?.applyPatchCalls?.length
                    ? doneResponse.applyPatchCalls
                    : streamedApplyPatchCalls,
                  final:
                    streamedToolCalls.length === 0 &&
                    streamedApplyPatchCalls.length === 0,
                }
              }

            response = await runStreamingTurn()
            agentDebug('runLoop step response ready', {
              sessionId,
              step,
              messageLength: response.message.length,
              toolCallCount: response.toolCalls.length,
              applyPatchCallCount: response.applyPatchCalls.length,
              final: response.final,
            })
            nextMessages.length = 0

            const ensureToolStatusMessage = async (
              activity: AgentToolActivity
            ) => {
              const existingMessageId = response.toolStatusMessageIds.get(
                activity.id
              )
              if (existingMessageId) {
                return existingMessageId
              }

              const messageId = createId('msg')
              response.toolStatusMessageIds.set(activity.id, messageId)
              await appendSessionMessages(sessionId, [
                {
                  id: messageId,
                  role: 'assistant',
                  kind: 'status',
                  content: '',
                  toolActivities: [activity],
                  createdAt: now(),
                },
              ])
              return messageId
            }

            for (const toolCall of response.toolCalls ?? []) {
              const toolStartedAt = performance.now()
              agentDebug('tool call started', {
                sessionId,
                step,
                id: toolCall.id,
                name: toolCall.name,
                input: toolCall.input,
              })
              const statusMessageId = await ensureToolStatusMessage({
                id: toolCall.id,
                name: toolCall.name,
                input: toolCall.input,
                status: 'running',
              })
              await updateSessionMessage(
                sessionId,
                statusMessageId,
                (message) => ({
                  ...message,
                  toolActivities: upsertToolActivity(message.toolActivities, {
                    id: toolCall.id,
                    name: toolCall.name,
                    input: toolCall.input,
                    status: 'running',
                  }),
                }),
                { persist: false }
              )
              let result
              try {
                result = await tools.runToolCall(toolCall)
              } catch (error) {
                stepHadFailedToolResult = true
                agentError('tool call failed', error)
                await updateSessionMessage(
                  sessionId,
                  statusMessageId,
                  (message) => ({
                    ...message,
                    toolActivities: completeToolActivity(
                      message.toolActivities,
                      toolCall.id,
                      'failed'
                    ),
                  }),
                  { persist: false }
                )
                nextMessages.push(
                  toToolMessage(toolCall.name, toolCall.id, {
                    status: 'failed',
                    output:
                      error instanceof Error
                        ? error.message
                        : 'Tool could not be applied.',
                  })
                )
                continue
              }
              agentDebug('tool call completed', {
                sessionId,
                step,
                id: toolCall.id,
                name: toolCall.name,
                elapsedMs: Math.round(performance.now() - toolStartedAt),
                resultLength:
                  typeof result === 'string'
                    ? result.length
                    : JSON.stringify(result ?? '').length,
              })
              await updateSessionMessage(
                sessionId,
                statusMessageId,
                (message) => ({
                  ...message,
                  toolActivities: completeToolActivity(
                    message.toolActivities,
                    toolCall.id
                  ),
                }),
                { persist: false }
              )
              const operation =
                result && typeof result === 'object' && 'operation' in result
                  ? (result.operation as AgentOperation)
                  : null
              if (operation) {
                appliedOperations.push(operation)
              }
              nextMessages.push(
                toToolMessage(toolCall.name, toolCall.id, result)
              )
              agentDebug('tool result queued for next turn', {
                sessionId,
                step,
                id: toolCall.id,
                nextMessageCount: nextMessages.length,
              })
            }

            for (const patchCall of response.applyPatchCalls ?? []) {
              if (appliedPatchCallIds.has(patchCall.id)) {
                continue
              }
              appliedPatchCallIds.add(patchCall.id)
              const statusMessageId = await ensureToolStatusMessage({
                id: patchCall.id,
                name: 'apply_patch',
                input: {
                  path: patchCall.operation.path,
                },
                status: 'running',
              })
              await updateSessionMessage(
                sessionId,
                statusMessageId,
                (message) => ({
                  ...message,
                  toolActivities: upsertToolActivity(message.toolActivities, {
                    id: patchCall.id,
                    name: 'apply_patch',
                    input: {
                      path: patchCall.operation.path,
                    },
                    status: 'running',
                  }),
                }),
                { persist: false }
              )
              try {
                const operation = await tools.applyPatchCall(patchCall, {
                  preview: permissionMode === 'interactive',
                })
                await updateSessionMessage(
                  sessionId,
                  statusMessageId,
                  (message) => ({
                    ...message,
                    toolActivities: completeToolActivity(
                      message.toolActivities,
                      patchCall.id
                    ),
                  }),
                  { persist: false }
                )
                appliedOperations.push(operation)
                if (permissionMode !== 'interactive') {
                  nextMessages.push(
                    toToolMessage('apply_patch', patchCall.id, {
                      status: 'completed',
                      operation,
                    })
                  )
                }
              } catch (error) {
                stepHadFailedToolResult = true
                await updateSessionMessage(
                  sessionId,
                  statusMessageId,
                  (message) => ({
                    ...message,
                    toolActivities: completeToolActivity(
                      message.toolActivities,
                      patchCall.id
                    ),
                  }),
                  { persist: false }
                )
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

            const stepOperations = appliedOperations.slice(
              operationCountBeforeStep
            )
            if (stepOperations.length) {
              for (const operation of stepOperations) {
                const statusMessageId = response.toolStatusMessageIds.get(
                  operation.id
                )
                if (!statusMessageId) {
                  continue
                }
                await updateSessionMessage(
                  sessionId,
                  statusMessageId,
                  (message) => ({
                    ...message,
                    operations: [...(message.operations ?? []), operation],
                  })
                )
              }

              if (
                permissionMode === 'interactive' &&
                stepOperations.some(
                  (operation) => operation.status === 'proposed'
                )
              ) {
                await flushSessionMessages(sessionId)
                setPendingOperations(appliedOperations)
                setStatus('waiting_confirmation')
                abortControllerRef.current = null
                continuationRef.current = {
                  sessionId,
                  recordReview: (operationId, reviewDecision, nextStatus) => {
                    const operation = appliedOperations.find(
                      (item) => item.id === operationId
                    )
                    if (!operation) {
                      return
                    }

                    operation.reviewDecision = reviewDecision
                    operation.status = nextStatus
                    nextMessages.push(
                      toToolMessage('apply_patch', operationId, {
                        status:
                          reviewDecision === 'approved'
                            ? 'completed'
                            : 'rejected',
                        operation,
                      })
                    )
                  },
                  resume: async () => {
                    const nextRunId = createId('run')
                    abortController = new AbortController()
                    setRunId(nextRunId)
                    setStatus('running')
                    abortControllerRef.current = abortController
                    continuationRef.current = null
                    try {
                      await runLoop(step + 1)
                    } catch (error) {
                      const aborted =
                        error instanceof DOMException &&
                        error.name === 'AbortError'
                      await settleSessionRunningToolActivities(
                        sessionId,
                        aborted ? 'completed' : 'failed'
                      )
                      await appendSessionMessages(sessionId, [
                        {
                          id: createId('msg'),
                          role: 'assistant',
                          kind: 'status',
                          content:
                            aborted
                              ? 'Agent run cancelled.'
                              : 'Agent run failed.',
                          createdAt: now(),
                        },
                      ])
                      await flushSessionMessages(sessionId)
                      setPendingOperations(appliedOperations)
                      setStatus(aborted ? 'cancelled' : 'error')
                      abortControllerRef.current = null
                    }
                  },
                }
                return
              }
            }

            if (
              !stepHadFailedToolResult &&
              (response.final ||
                (!response.toolCalls?.length &&
                  !response.applyPatchCalls?.length))
            ) {
              if (!response.message) {
                await appendSessionMessages(sessionId, [
                  {
                    id: createId('msg'),
                    role: 'assistant',
                    kind: 'text',
                    content: 'Done.',
                    phase: 'final_answer',
                    createdAt: now(),
                  },
                ])
              }
              await flushSessionMessages(sessionId)
              const nextStatus =
                permissionMode === 'interactive' &&
                appliedOperations.some(
                  (operation) => operation.status === 'proposed'
                )
                  ? 'waiting_confirmation'
                  : 'completed'
              if (nextStatus === 'completed') {
                await tools.finalizeSyncSettlement()
              }
              setPendingOperations(appliedOperations)
              setStatus(nextStatus)
              abortControllerRef.current = null
              return
            }
          }

          throw new Error('Agent stopped after reaching the step limit.')
        }

        await runLoop(0)
      } catch (error) {
        agentError('sendMessage failed', error)
        if (error instanceof DOMException && error.name === 'AbortError') {
          await settleSessionRunningToolActivities(sessionId, 'completed')
          await appendSessionMessages(sessionId, [
            {
              id: createId('msg'),
              role: 'assistant',
              kind: 'status',
              content: 'Agent run cancelled.',
              createdAt: now(),
            },
          ])
          await flushSessionMessages(sessionId)
          setPendingOperations([])
          setStatus('cancelled')
          return
        }

        await settleSessionRunningToolActivities(sessionId, 'failed')
        await appendSessionMessages(sessionId, [
          {
            id: createId('msg'),
            role: 'assistant',
            kind: 'status',
            content: 'Agent run failed.',
            createdAt: now(),
          },
        ])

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
        await flushSessionMessages(sessionId)
        setPendingOperations(appliedOperations)
        setStatus('error')
      } finally {
        abortControllerRef.current = null
      }
    },
    [
      aiConfig,
      agentMode,
      appendSessionMessages,
      context,
      createNewSession,
      currentSessionId,
      flushSessionMessages,
      permissionMode,
      setRuntimeSessionState,
      status,
      tools,
      replaceSessionMessages,
      settleSessionRunningToolActivities,
      updateSessionContextBudget,
      updateSessionMessage,
    ]
  )

  const editLastUserMessage = useCallback(
    async (content: string) => {
      if (
        !currentSessionId ||
        status === 'running' ||
        status === 'applying' ||
        status === 'waiting_confirmation'
      ) {
        return
      }

      const sessionMessages =
        messagesBySessionRef.current[currentSessionId] ?? []
      let lastUserMessageIndex = -1
      for (let index = sessionMessages.length - 1; index >= 0; index -= 1) {
        const message = sessionMessages[index]
        if (message.role === 'user' && message.kind === 'text') {
          lastUserMessageIndex = index
          break
        }
      }
      if (lastUserMessageIndex === -1) {
        return
      }

      await sendMessage(content, {
        historyMessages: sessionMessages.slice(0, lastUserMessageIndex),
      })
    },
    [currentSessionId, sendMessage, status]
  )

  const retryLastUserMessage = useCallback(async () => {
    if (
      !currentSessionId ||
      status === 'running' ||
      status === 'applying' ||
      status === 'waiting_confirmation'
    ) {
      return
    }

    const sessionMessages = messagesBySessionRef.current[currentSessionId] ?? []
    let lastUserMessageIndex = -1
    for (let index = sessionMessages.length - 1; index >= 0; index -= 1) {
      const message = sessionMessages[index]
      if (message.role === 'user' && message.kind === 'text') {
        lastUserMessageIndex = index
        break
      }
    }
    if (lastUserMessageIndex === -1) {
      return
    }

    const content = sessionMessages[lastUserMessageIndex].content?.trim()
    if (!content) {
      return
    }

    await sendMessage(content, {
      historyMessages: sessionMessages.slice(0, lastUserMessageIndex),
    })
  }, [currentSessionId, sendMessage, status])

  const reviewOperation = useCallback(
    async (operationId: string, reviewDecision: 'approved' | 'rejected') => {
      const operation = pendingOperations.find(
        (item) => item.id === operationId
      )
      if (!operation) {
        return false
      }

      const shouldApplyReviewedOperation =
        reviewDecision === 'approved' && operation.status === 'proposed'
      const nextStatus = reviewDecision === 'approved' ? 'applied' : 'skipped'
      const updateReviewedOperation = () => {
        setPendingOperations((prev) =>
          prev.map((item) =>
            item.id === operationId
              ? { ...item, reviewDecision, status: nextStatus }
              : item
          )
        )

        if (!currentSessionId) {
          return undefined
        }

        const nextMessages = (messagesBySession[currentSessionId] ?? []).map(
          (message) =>
            message.operations?.some((item) => item.id === operationId)
              ? {
                  ...message,
                  operations: message.operations.map((item) =>
                    item.id === operationId
                      ? {
                          ...item,
                          reviewDecision,
                          status: nextStatus,
                        }
                      : item
                  ),
                }
              : message
        )

        setMessagesBySessionState((previous) => ({
          ...previous,
          [currentSessionId]: nextMessages,
        }))

        return nextMessages
      }

      try {
        if (shouldApplyReviewedOperation) {
          await tools.applyReviewedOperation(operation)
        }

        if (
          reviewDecision === 'rejected' &&
          operation.status === 'applied' &&
          operation.rollback
        ) {
          await tools.rollbackOperation(operation.rollback)
        }

        const nextMessages = updateReviewedOperation()
        if (currentSessionId && nextMessages) {
          await saveAgentMessages(currentSessionId, nextMessages)
        }

        const continuation = continuationRef.current
        if (continuation?.sessionId === currentSessionId) {
          continuation.recordReview(operationId, reviewDecision, nextStatus)
          const hasPendingProposedOperation = nextMessages?.some((message) =>
            message.operations?.some(
              (item) =>
                item.status === 'proposed' &&
                (item.reviewDecision ?? 'pending') === 'pending'
            )
          )
          if (!hasPendingProposedOperation) {
            await continuation.resume()
          }
        }
        return true
      } catch (error) {
        if (!currentSessionId) {
          return false
        }

        if (reviewDecision === 'rejected') {
          return false
        }

        await appendSessionMessages(currentSessionId, [
          {
            id: createId('msg'),
            role: 'system',
            kind: 'error',
            content:
              error instanceof Error
                ? error.message
                : 'Patch could not be applied because the document changed.',
            createdAt: now(),
          },
        ])
        return false
      }
    },
    [
      appendSessionMessages,
      currentSessionId,
      flushSessionMessages,
      messagesBySession,
      pendingOperations,
      setMessagesBySessionState,
      tools,
    ]
  )

  const cancelRun = useCallback(async () => {
    if (!currentSessionId) {
      return
    }

    abortControllerRef.current?.abort()
    setStatus('cancelled')
    setPendingOperations([])
  }, [currentSessionId])

  return {
    sessions,
    currentSession,
    currentSessionId,
    messages,
    status,
    pendingOperations,
    permissionMode,
    agentMode,
    runtimeSession,
    runId,
    createNewSession,
    forkSessionThroughMessage,
    deleteSession,
    selectSession,
    setPermissionMode,
    setAgentMode,
    showSessionList,
    sendMessage,
    editLastUserMessage,
    retryLastUserMessage,
    cancelRun,
    reviewOperation,
  }
}
