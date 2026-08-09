import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type {
  AgentChatMessage,
  AgentCompileResult,
  AgentContextBudget,
  AgentMessageContentPart,
  AgentMode,
  AgentOperation,
  AgentPermissionMode,
  AgentRunStatus,
  AgentRuntimeSessionState,
  AgentSession,
  AgentStreamEvent,
  AgentToolActivity,
  AgentTurnOrigin,
  AgentVisualAttachment,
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
import {
  AgentRuntimeError,
  buildAgentRunErrorMessage,
  buildAgentToolFailureOutput,
  classifyAgentError,
  ERROR_TYPE,
  fatalAgentError,
  markRetryExhausted,
  toAgentRuntimeError,
} from '../runtime/agent-errors'
import { buildAgentSystemPrompt } from '../prompts/agent-prompts'
import { loadAgentSkill } from '../skills/skill-registry'
import { useAgentSettings } from './use-agent-settings'
import {
  DEFAULT_AGENT_SESSION_TITLE,
  readStoredAgentSettings,
} from '../settings/agent-settings'
import {
  deleteAgentSession,
  listAgentSessions,
  loadAgentMessages,
  replaceAgentMessages,
  saveAgentMessages,
  saveAgentSession,
} from '../storage/agent-session-store'
import {
  AGENT_SESSION_CHANNEL_NAME,
  AGENT_SESSION_LOCK_HEARTBEAT_MS,
  AGENT_SESSION_LOCK_TTL_MS,
  type AgentSessionChannelMessage,
  type AgentSessionChannelOutgoingMessage,
} from '../storage/agent-session-channel'
import { createId } from '../utils/create-id'
import {
  type AgentEncodedVisualAttachment,
  buildAgentVisualMessageContent,
  describeAgentAttachmentsForModel,
} from '../utils/visual-attachments'
import { t } from 'i18next'

const AGENT_RETRY_ATTEMPTS = 3
const AGENT_RETRY_BASE_DELAY_MS = 600
const AGENT_CLIENT_INSTANCE_ID_KEY = 'agent-client-instance-id'
const AGENT_ERROR_PREFIX = '[agent]'
const MAX_COMPILE_MODE_COMPILE_ATTEMPTS = 10

const ACTIVE_AGENT_RUN_STATUSES = new Set<AgentRunStatus>([
  'running',
  'cancelling',
  'applying',
  'waiting_confirmation',
  'waiting_patch_conflict',
])

function isActiveAgentRunStatus(status: AgentRunStatus) {
  return ACTIVE_AGENT_RUN_STATUSES.has(status)
}

function agentError(message: string, error: unknown) {
  console.error(AGENT_ERROR_PREFIX, message, error)
}

function now() {
  return new Date().toISOString()
}

function sleep(ms: number, signal?: AbortSignal) {
  if (signal?.aborted) {
    throw new DOMException('Agent run cancelled.', 'AbortError')
  }

  let onAbort: (() => void) | null = null
  return new Promise<void>((resolve, reject) => {
    const timeout = window.setTimeout(resolve, ms)
    onAbort = () => {
      window.clearTimeout(timeout)
      reject(new DOMException('Agent run cancelled.', 'AbortError'))
    }
    signal?.addEventListener('abort', onAbort, { once: true })
  }).finally(() => {
    if (onAbort) {
      signal?.removeEventListener('abort', onAbort)
    }
  })
}

async function withRetry<T>(
  run: () => Promise<T>,
  options: {
    attempts?: number
    signal?: AbortSignal
    shouldRetry?: (error: unknown) => boolean
  } = {}
) {
  const attempts = Math.max(1, options.attempts ?? AGENT_RETRY_ATTEMPTS)
  let lastError: unknown

  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await run()
    } catch (error) {
      if (options.signal?.aborted) {
        throw new DOMException('Agent run cancelled.', 'AbortError')
      }

      lastError = error
      const info = classifyAgentError(error)
      if (
        info.recoverability !== 'retryable' ||
        options.shouldRetry?.(error) === false
      ) {
        throw toAgentRuntimeError(error)
      }

      if (attempt === attempts - 1) {
        throw markRetryExhausted(error)
      }

      await sleep(AGENT_RETRY_BASE_DELAY_MS * 2 ** attempt, options.signal)
    }
  }

  throw markRetryExhausted(lastError)
}

function isRetrySafeTool(toolName: PaperAgentTool) {
  return toolName === 'readSource' || toolName === 'searchSource'
}

function getPatchFailureSuggestion(errorType: string) {
  if (
    errorType === ERROR_TYPE.PATCH_CONTEXT_MISSING ||
    errorType === ERROR_TYPE.PATCH_AMBIGUOUS ||
    errorType === ERROR_TYPE.SOURCE_VERSION_CONFLICT ||
    errorType === ERROR_TYPE.SUMMARY_VERSION_CONFLICT ||
    errorType === ERROR_TYPE.INVALID_PATCH
  ) {
    return 'Read the target source and Composer context again, then produce a smaller edit with current surrounding context.'
  }
  return undefined
}

function isPatchConflictError(errorType: string) {
  return (
    errorType === ERROR_TYPE.PATCH_CONTEXT_MISSING ||
    errorType === ERROR_TYPE.PATCH_AMBIGUOUS ||
    errorType === ERROR_TYPE.SOURCE_VERSION_CONFLICT ||
    errorType === ERROR_TYPE.SUMMARY_VERSION_CONFLICT
  )
}

function toToolMessage(
  toolName: string,
  toolCallId: string,
  result: unknown
): AgentTurnMessage {
  return {
    role: 'tool',
    content: [
      {
        type: 'tool-result',
        toolName,
        toolCallId,
        output: {
          type: 'text',
          value:
            typeof result === 'string'
              ? result
              : JSON.stringify(result, null, 2),
        },
      },
    ],
  }
}

function toModelCompileResult(result: AgentCompileResult) {
  return {
    status: result.status,
    pdfGenerated: result.pdfGenerated,
    errorCount: result.errorCount,
    warningCount: result.warningCount,
    typesettingCount: result.typesettingCount,
    entries: result.entries,
    stoppedOnFirstError: result.stoppedOnFirstError,
    pdfPageCount: result.pdfPageCount,
    pdfPageCountError: result.pdfPageCountError,
  }
}

type VisualAnalysisRuntimeResult = {
  status: string
  images: unknown
  visualMessage: {
    content: AgentMessageContentPart[]
  }
}

function isVisualAnalysisRuntimeResult(
  result: unknown
): result is VisualAnalysisRuntimeResult {
  if (typeof result !== 'object' || result === null) {
    return false
  }
  const candidate = result as Partial<VisualAnalysisRuntimeResult>
  return Boolean(
    candidate.visualMessage &&
    Array.isArray(candidate.visualMessage.content) &&
    'images' in candidate
  )
}

function toModelVisualAnalysisResult(result: VisualAnalysisRuntimeResult) {
  return {
    status: result.status,
    images: result.images,
  }
}

function isVisualAnalysisTool(toolName: PaperAgentTool) {
  return toolName === 'analyzeImages' || toolName === 'analyzeProjectImages'
}

function buildCompileLimitResult(
  previousResult: AgentCompileResult | null
): AgentCompileResult {
  return {
    status: 'compile-limit-reached',
    pdfGenerated: previousResult?.pdfGenerated ?? false,
    errorCount: previousResult?.errorCount ?? 0,
    warningCount: previousResult?.warningCount ?? 0,
    typesettingCount: previousResult?.typesettingCount ?? 0,
    entries: [
      {
        level: 'error',
        message: `Stopped after ${MAX_COMPILE_MODE_COMPILE_ATTEMPTS} compile attempts without reaching a successful build.`,
      },
      ...(previousResult?.entries ?? []),
    ],
    stoppedOnFirstError: previousResult?.stoppedOnFirstError ?? false,
    pdfPageCount: previousResult?.pdfPageCount,
    pdfPageCountError: previousResult?.pdfPageCountError,
  }
}

function isSuccessfulCompileResult(result: AgentCompileResult) {
  return result.pdfGenerated && result.errorCount === 0
}

function getMessagePreview(message: AgentChatMessage) {
  if (message.content?.trim()) {
    return message.content.trim().replace(/\s+/g, ' ').slice(0, 160)
  }

  if (message.operations?.length) {
    return t('agent_project_change_count', {
      count: message.operations.length,
    })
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
    if (
      preview &&
      message.kind !== 'status' &&
      message.kind !== 'reasoning'
    ) {
      return preview
    }
  }

  return getMessagePreview(messages[messages.length - 1] as AgentChatMessage)
}

function getSessionTitle(content: string) {
  return (
    content.trim().replace(/\s+/g, ' ').slice(0, 48) ||
    DEFAULT_AGENT_SESSION_TITLE
  )
}

function createSession(projectId: string): AgentSession {
  const createdAt = now()
  return {
    id: createId('session'),
    projectId,
    title: DEFAULT_AGENT_SESSION_TITLE,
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

function areSetsEqual<T>(left: Set<T>, right: Set<T>) {
  if (left.size !== right.size) {
    return false
  }

  for (const value of left) {
    if (!right.has(value)) {
      return false
    }
  }

  return true
}

function getReviewedOperationContext(operation: AgentOperation) {
  const reviewDecision = operation.reviewDecision ?? 'approved'
  const status = operation.status ?? 'applied'

  if (reviewDecision === 'pending' && status === 'proposed') {
    return null
  }

  return {
    type: operation.type,
    status,
    reviewDecision,
    target: operation.diffTarget?.absolutePath,
    diffLines: operation.diffLines,
  }
}

function markAutonomousOperationApproved(operation: AgentOperation) {
  if (operation.status !== 'applied') {
    return operation
  }

  return {
    ...operation,
    reviewDecision: 'approved' as const,
  }
}

function buildAgentTurnMessages(
  messages: AgentChatMessage[],
  visualInputs: Record<string, AgentEncodedVisualAttachment[]> = {}
) {
  const result: AgentTurnMessage[] = []

  for (const message of messages) {
    const encodedAttachments = visualInputs[message.id] ?? []
    if (
      message.kind === 'text' &&
      (message.content?.trim() ||
        encodedAttachments.length > 0 ||
        Boolean(message.attachments?.length))
    ) {
      const attachmentSummary =
        encodedAttachments.length > 0
          ? ''
          : describeAgentAttachmentsForModel(message.attachments ?? [])
      result.push({
        role: message.role === 'system' ? 'user' : message.role,
        content:
          encodedAttachments.length > 0
            ? buildAgentVisualMessageContent(
                message.content ?? '',
                encodedAttachments
              )
            : attachmentSummary
              ? `${message.content ?? ''}\n\n${attachmentSummary}`
              : (message.content ?? ''),
        phase:
          message.role === 'assistant'
            ? (message.phase ?? 'final_answer')
            : undefined,
      })
    }

    const reviewedOperations =
      message.operations
        ?.map(getReviewedOperationContext)
        .filter(
          (
            operation
          ): operation is NonNullable<
            ReturnType<typeof getReviewedOperationContext>
          > => operation !== null
        ) ?? []
    if (reviewedOperations.length > 0) {
      result.push({
        role: 'user',
        content: `Previously reviewed Agent changes:\n${JSON.stringify(
          reviewedOperations,
          null,
          2
        )}`,
      })
    }

    if (message.compileResult) {
      result.push({
        role: 'user',
        content: `Previous LaTeX compile result:\n${JSON.stringify(
          toModelCompileResult(message.compileResult),
          null,
          2
        )}`,
      })
    }

    for (const activity of message.toolActivities ?? []) {
      if (activity.name !== 'loadSkill' || activity.status !== 'completed') {
        continue
      }

      const name = activity.input?.name
      if (typeof name !== 'string' || !name.trim()) {
        continue
      }

      const normalizedName = name.trim()
      result.push(
        {
          role: 'assistant',
          content: [
            {
              type: 'tool-call',
              toolCallId: activity.id,
              toolName: 'loadSkill',
              input: { name: normalizedName },
            },
          ],
        },
        {
          role: 'tool',
          content: [
            {
              type: 'tool-result',
              toolCallId: activity.id,
              toolName: 'loadSkill',
              output: {
                type: 'text',
                value: JSON.stringify(loadAgentSkill(normalizedName)),
              },
            },
          ],
        }
      )
    }
  }

  return result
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
  const pendingPatchConflictIds = new Set(
    messages.flatMap(message =>
      message.patchConflict?.status === 'pending'
        ? [message.patchConflict.id]
        : []
    )
  )
  const nextMessages = messages.map(message => {
    const patchConflict =
      message.patchConflict?.status === 'pending'
        ? undefined
        : message.patchConflict
    const patchConflictChanged = patchConflict !== message.patchConflict

    if (patchConflictChanged) {
      changed = true
    }

    if (!message.operations?.length) {
      if (!patchConflictChanged) {
        return message
      }
      return {
        ...message,
        patchConflict,
      }
    }

    let operationsChanged = false
    const operations = message.operations.map(operation => {
      if (pendingPatchConflictIds.has(operation.id)) {
        operationsChanged = true
        changed = true
        return {
          ...operation,
          status: 'cancelled' as const,
          error:
            operation.error ??
            'Patch conflict was cancelled when leaving the session.',
        }
      }

      if (
        operation.status === 'conflict' ||
        operation.status === 'cancelled' ||
        operation.status === 'error' ||
        operation.status === 'skipped'
      ) {
        return operation
      }

      if ((operation.reviewDecision ?? 'pending') !== 'pending') {
        return operation
      }

      operationsChanged = true
      changed = true
      return {
        ...operation,
        reviewDecision: 'approved' as const,
        status: 'applied' as const,
      }
    })

    if (!operationsChanged && !patchConflictChanged) {
      return message
    }

    return {
      ...message,
      patchConflict,
      operations,
    }
  })

  return {
    changed,
    messages: nextMessages,
  }
}

function getReviewToolName(operation: AgentOperation) {
  if (operation.type === 'update-summary') {
    return 'editSummary'
  }
  return 'apply_patch'
}

function getLatestRollbackableTurnId(messages: AgentChatMessage[]) {
  let latestTurnId: string | null = null
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index]
    if (message.agentTurnId) {
      latestTurnId = message.agentTurnId
      break
    }
  }

  if (!latestTurnId) {
    return null
  }

  const hasRollbackableOperation = getTurnOperations(
    messages,
    latestTurnId
  ).some(operation => operation.status === 'applied' && operation.rollback)

  return hasRollbackableOperation ? latestTurnId : null
}

function getTurnOperations(messages: AgentChatMessage[], turnId: string) {
  return messages
    .filter(message => message.agentTurnId === turnId)
    .flatMap(message => message.operations ?? [])
}

function upsertToolActivity(
  activities: AgentToolActivity[] | undefined,
  activity: AgentToolActivity
) {
  const previous = activities ?? []
  const index = previous.findIndex(item => item.id === activity.id)
  if (index === -1) {
    return [...previous, activity]
  }

  return previous.map(item => (item.id === activity.id ? activity : item))
}

function completeToolActivity(
  activities: AgentToolActivity[] | undefined,
  id: string,
  status: Exclude<AgentToolActivity['status'], 'running'> = 'completed'
) {
  return (activities ?? []).map(activity =>
    activity.id === id ? { ...activity, status } : activity
  )
}

function settleRunningToolActivities(
  messages: AgentChatMessage[],
  status: Exclude<AgentToolActivity['status'], 'running'>
) {
  let changed = false
  const nextMessages = messages.map(message => {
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
  reasoningSummary?: string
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

type AgentReviewContinuation = {
  type: 'review'
  sessionId: string
  recordReview: (
    operationId: string,
    reviewDecision: 'approved' | 'rejected',
    status: NonNullable<AgentOperation['status']>
  ) => void
  recordFailure: (operation: AgentOperation, error: unknown) => void
  resume: () => Promise<void>
}

type AgentPatchConflictContinuation = {
  type: 'patch_conflict'
  sessionId: string
  resume: () => Promise<void>
  cancel: () => Promise<void>
}

type AgentRunContinuation =
  | AgentReviewContinuation
  | AgentPatchConflictContinuation

export function useAgentChat() {
  const context = useAgentContext()
  const contextRef = useRef(context)
  const agentSettings = useAgentSettings()
  const agentPromptSettings = useMemo(
    () => ({
      summaryLanguage: agentSettings.summaryLanguage,
      bodyLanguage: agentSettings.bodyLanguage,
    }),
    [agentSettings.bodyLanguage, agentSettings.summaryLanguage]
  )
  const [sessions, setSessionsState] = useState<AgentSession[]>([])
  const sessionsRef = useRef<AgentSession[]>([])
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null)
  const currentSessionIdRef = useRef<string | null>(null)
  const [lockedSessionIds, setLockedSessionIdsState] = useState<Set<string>>(
    () => new Set()
  )
  const lockedSessionIdsRef = useRef<Set<string>>(new Set())
  const remoteOpenSessionsRef = useRef<Map<string, Map<string, number>>>(
    new Map()
  )
  const sessionChannelRef = useRef<BroadcastChannel | null>(null)
  const [messagesBySession, setMessagesBySession] = useState<
    Record<string, AgentChatMessage[]>
  >({})
  const messagesBySessionRef = useRef<Record<string, AgentChatMessage[]>>({})
  const [statusBySession, setStatusBySessionState] = useState<
    Record<string, AgentRunStatus>
  >({})
  const statusBySessionRef = useRef<Record<string, AgentRunStatus>>({})
  const [activeRunSessionId, setActiveRunSessionIdState] = useState<
    string | null
  >(null)
  const activeRunSessionIdRef = useRef<string | null>(null)
  const [permissionMode, setPermissionMode] = useState<AgentPermissionMode>(
    () => readStoredAgentSettings().defaultPermissionMode
  )
  const [agentMode, setAgentMode] = useState<AgentMode>(
    () => readStoredAgentSettings().defaultMode
  )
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
  currentSessionIdRef.current = currentSessionId

  const setActiveRunSessionId = useCallback((sessionId: string | null) => {
    activeRunSessionIdRef.current = sessionId
    setActiveRunSessionIdState(sessionId)
  }, [])

  const setSessionStatus = useCallback(
    (sessionId: string, status: AgentRunStatus) => {
      const nextStatusBySession = {
        ...statusBySessionRef.current,
        [sessionId]: status,
      }
      statusBySessionRef.current = nextStatusBySession
      setStatusBySessionState(nextStatusBySession)

      if (isActiveAgentRunStatus(status)) {
        setActiveRunSessionId(sessionId)
      } else if (activeRunSessionIdRef.current === sessionId) {
        setActiveRunSessionId(null)
      }
    },
    [setActiveRunSessionId]
  )

  const setStatus = useCallback(
    (status: AgentRunStatus) => {
      const sessionId =
        activeRunSessionIdRef.current ?? currentSessionIdRef.current
      if (sessionId) {
        setSessionStatus(sessionId, status)
      }
    },
    [setSessionStatus]
  )

  const setRuntimeSessionState = useCallback(
    (state: AgentRuntimeSessionState | null) => {
      const current = runtimeSessionRef.current
      if (
        state &&
        current &&
        state.sessionId === current.sessionId &&
        state.stateVersion < current.stateVersion
      ) {
        return
      }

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

  const buildRuntimeSystemPrompt = useCallback(
    () =>
      buildAgentSystemPrompt(
        contextRef.current,
        agentMode,
        agentPromptSettings
      ),
    [agentMode, agentPromptSettings]
  )

  const setLockedSessionIds = useCallback(
    (nextLockedSessionIds: Set<string>) => {
      lockedSessionIdsRef.current = nextLockedSessionIds
      setLockedSessionIdsState(previous =>
        areSetsEqual(previous, nextLockedSessionIds)
          ? previous
          : nextLockedSessionIds
      )
    },
    []
  )

  const refreshLockedSessions = useCallback(() => {
    const timestamp = Date.now()
    const nextLockedSessionIds = new Set<string>()

    for (const [
      sessionId,
      clients,
    ] of remoteOpenSessionsRef.current.entries()) {
      for (const [clientInstanceId, expiresAt] of clients.entries()) {
        if (expiresAt <= timestamp) {
          clients.delete(clientInstanceId)
        }
      }

      if (clients.size === 0) {
        remoteOpenSessionsRef.current.delete(sessionId)
      } else {
        nextLockedSessionIds.add(sessionId)
      }
    }

    setLockedSessionIds(nextLockedSessionIds)
  }, [setLockedSessionIds])

  const publishSessionChannelMessage = useCallback(
    (message: AgentSessionChannelOutgoingMessage) => {
      const clientInstanceId = clientInstanceIdRef.current
      if (!clientInstanceId) {
        return
      }

      sessionChannelRef.current?.postMessage({
        ...message,
        projectId: context.projectId,
        clientInstanceId,
      } satisfies AgentSessionChannelMessage)
    },
    [context.projectId]
  )

  const removeLocalSessionState = useCallback(
    (sessionId: string) => {
      setMessagesBySessionState(previous => {
        if (!(sessionId in previous)) {
          return previous
        }
        const { [sessionId]: _removedSession, ...remaining } = previous
        return remaining
      })

      const { [sessionId]: _removedStatus, ...remainingStatuses } =
        statusBySessionRef.current
      statusBySessionRef.current = remainingStatuses
      setStatusBySessionState(remainingStatuses)

      if (activeRunSessionIdRef.current === sessionId) {
        abortControllerRef.current?.abort()
        abortControllerRef.current = null
        setActiveRunSessionId(null)
        setPendingOperations([])
        continuationRef.current = null
      }

      if (currentSessionIdRef.current === sessionId) {
        setCurrentSessionId(null)
      }
      if (runtimeSessionRef.current?.sessionId === sessionId) {
        setRuntimeSessionState(null)
      }
    },
    [
      setActiveRunSessionId,
      setMessagesBySessionState,
      setRuntimeSessionState,
    ]
  )

  const syncProjectSessions = useCallback(
    async (options: { deletedSessionId?: string } = {}) => {
      const projectSessions = await listAgentSessions(context.projectId)
      const projectSessionIds = new Set(
        projectSessions.map(session => session.id)
      )
      sessionsRef.current = projectSessions
      setSessionsState(projectSessions)

      if (options.deletedSessionId) {
        removeLocalSessionState(options.deletedSessionId)
      }

      const currentSessionId = currentSessionIdRef.current
      if (currentSessionId && !projectSessionIds.has(currentSessionId)) {
        removeLocalSessionState(currentSessionId)
      }
    },
    [context.projectId, removeLocalSessionState]
  )

  const saveAgentSessionAndPublish = useCallback(
    async (session: AgentSession) => {
      await saveAgentSession(session)
      publishSessionChannelMessage({
        type: 'session-list-changed',
        sessionId: session.id,
      })
    },
    [publishSessionChannelMessage]
  )

  const deleteAgentSessionAndPublish = useCallback(
    async (sessionId: string) => {
      await deleteAgentSession(sessionId)
      publishSessionChannelMessage({
        type: 'session-deleted',
        sessionId,
      })
    },
    [publishSessionChannelMessage]
  )

  const messages = useMemo(
    () => (currentSessionId ? (messagesBySession[currentSessionId] ?? []) : []),
    [currentSessionId, messagesBySession]
  )
  const status = currentSessionId
    ? (statusBySession[currentSessionId] ?? 'idle')
    : 'idle'
  const backgroundRunSessionId =
    activeRunSessionId && activeRunSessionId !== currentSessionId
      ? activeRunSessionId
      : null
  const currentSessionLocked = currentSessionId
    ? lockedSessionIds.has(currentSessionId)
    : false
  const currentSession = useMemo(
    () =>
      currentSessionId
        ? (sessions.find(session => session.id === currentSessionId) ?? null)
        : null,
    [currentSessionId, sessions]
  )
  const latestRollbackableTurnId = useMemo(
    () => getLatestRollbackableTurnId(messages),
    [messages]
  )

  useEffect(() => {
    const channel = new BroadcastChannel(AGENT_SESSION_CHANNEL_NAME)
    sessionChannelRef.current = channel
    remoteOpenSessionsRef.current.clear()
    refreshLockedSessions()

    const handleMessage = (event: MessageEvent<AgentSessionChannelMessage>) => {
      const message = event.data
      if (
        message.projectId !== context.projectId ||
        message.clientInstanceId === clientInstanceIdRef.current
      ) {
        return
      }

      if (message.type === 'sync-request') {
        const sessionIds = new Set([
          currentSessionIdRef.current,
          activeRunSessionIdRef.current,
        ])
        for (const sessionId of sessionIds) {
          if (!sessionId) {
            continue
          }
          publishSessionChannelMessage({
            type: 'session-opened',
            sessionId,
          })
        }
        return
      }

      if (message.type === 'session-opened') {
        const clients =
          remoteOpenSessionsRef.current.get(message.sessionId) ?? new Map()
        clients.set(
          message.clientInstanceId,
          Date.now() + AGENT_SESSION_LOCK_TTL_MS
        )
        remoteOpenSessionsRef.current.set(message.sessionId, clients)
        refreshLockedSessions()
        return
      }

      if (message.type === 'session-list-changed') {
        void syncProjectSessions()
        return
      }

      if (message.type === 'session-deleted') {
        remoteOpenSessionsRef.current.delete(message.sessionId)
        refreshLockedSessions()
        void syncProjectSessions({ deletedSessionId: message.sessionId })
        return
      }

      const clients = remoteOpenSessionsRef.current.get(message.sessionId)
      clients?.delete(message.clientInstanceId)
      if (clients?.size === 0) {
        remoteOpenSessionsRef.current.delete(message.sessionId)
      }
      refreshLockedSessions()
    }

    channel.addEventListener('message', handleMessage)
    publishSessionChannelMessage({ type: 'sync-request' })
    const cleanupInterval = window.setInterval(
      refreshLockedSessions,
      AGENT_SESSION_LOCK_HEARTBEAT_MS
    )

    return () => {
      const clientInstanceId = clientInstanceIdRef.current
      const sessionIds = new Set([
        currentSessionIdRef.current,
        activeRunSessionIdRef.current,
      ])
      if (clientInstanceId) {
        for (const sessionId of sessionIds) {
          if (!sessionId) {
            continue
          }
          channel.postMessage({
            type: 'session-closed',
            projectId: context.projectId,
            sessionId,
            clientInstanceId,
          } satisfies AgentSessionChannelMessage)
        }
      }
      window.clearInterval(cleanupInterval)
      channel.removeEventListener('message', handleMessage)
      channel.close()
      if (sessionChannelRef.current === channel) {
        sessionChannelRef.current = null
      }
      remoteOpenSessionsRef.current.clear()
    }
  }, [
    context.projectId,
    publishSessionChannelMessage,
    refreshLockedSessions,
    syncProjectSessions,
  ])

  useEffect(() => {
    const sessionIds = Array.from(
      new Set([currentSessionId, activeRunSessionId].filter(Boolean))
    ) as string[]
    if (sessionIds.length === 0) {
      return
    }

    const publishOpened = () => {
      for (const sessionId of sessionIds) {
        publishSessionChannelMessage({
          type: 'session-opened',
          sessionId,
        })
      }
    }
    const publishClosed = () => {
      for (const sessionId of sessionIds) {
        publishSessionChannelMessage({
          type: 'session-closed',
          sessionId,
        })
      }
    }

    publishOpened()
    const heartbeatInterval = window.setInterval(
      publishOpened,
      AGENT_SESSION_LOCK_HEARTBEAT_MS
    )
    window.addEventListener('beforeunload', publishClosed)

    return () => {
      window.clearInterval(heartbeatInterval)
      window.removeEventListener('beforeunload', publishClosed)
      publishClosed()
    }
  }, [activeRunSessionId, currentSessionId, publishSessionChannelMessage])

  const runtimeSessionId = activeRunSessionId ?? currentSessionId

  useEffect(() => {
    if (!runtimeSessionId || !clientInstanceIdRef.current) {
      setRuntimeSessionState(null)
      return
    }

    let cancelled = false
    const clientInstanceId = clientInstanceIdRef.current
    const projectId = context.projectId
    const messages = messagesBySessionRef.current[runtimeSessionId] ?? []

    void openAgentRuntimeSession(projectId, {
      sessionId: runtimeSessionId,
      clientInstanceId,
      system: buildRuntimeSystemPrompt(),
      messages: buildAgentTurnMessages(messages),
      mode: agentMode,
      contextBudget: sessionsRef.current.find(
        session => session.id === runtimeSessionId
      )?.contextBudget,
    })
      .then(state => {
        if (!cancelled) {
          setRuntimeSessionState({
            ...state,
            contextBudget:
              state.contextBudget ??
              sessionsRef.current.find(
                session => session.id === runtimeSessionId
              )?.contextBudget,
          })
        }
      })
      .catch(() => {
        if (!cancelled) {
          setRuntimeSessionState(null)
        }
      })

    return () => {
      cancelled = true
    }
  }, [
    agentMode,
    buildRuntimeSystemPrompt,
    context.projectId,
    runtimeSessionId,
    setRuntimeSessionState,
  ])

  useEffect(() => {
    if (!runtimeSessionId || !clientInstanceIdRef.current) {
      return
    }

    let cancelled = false
    const clientInstanceId = clientInstanceIdRef.current
    const projectId = context.projectId
    const interval = window.setInterval(() => {
      void heartbeatAgentRuntimeSession(projectId, {
        sessionId: runtimeSessionId,
        clientInstanceId,
      })
        .then(state => {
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
        sessionId: runtimeSessionId,
        clientInstanceId,
      })
    }
  }, [context.projectId, runtimeSessionId, setRuntimeSessionState])

  useEffect(() => {
    let cancelled = false

    abortControllerRef.current?.abort()
    abortControllerRef.current = null
    setCurrentSessionId(null)
    setMessagesBySessionState(() => ({}))
    statusBySessionRef.current = {}
    setStatusBySessionState({})
    setActiveRunSessionId(null)
    setRuntimeSessionState(null)
    setPendingOperations([])
    continuationRef.current = null

    listAgentSessions(context.projectId).then(projectSessions => {
      if (!cancelled) {
        sessionsRef.current = projectSessions
        setSessionsState(projectSessions)
      }
    })

    return () => {
      cancelled = true
    }
  }, [
    context.projectId,
    setActiveRunSessionId,
    setMessagesBySessionState,
    setRuntimeSessionState,
  ])

  const setSessions = useCallback((nextSessions: AgentSession[]) => {
    sessionsRef.current = nextSessions
    setSessionsState(nextSessions)
  }, [])

  const updateSessionContextBudget = useCallback(
    async (sessionId: string, contextBudget: AgentContextBudget) => {
      const session = sessionsRef.current.find(item => item.id === sessionId)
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
          ...sessionsRef.current.filter(item => item.id !== sessionId),
        ])
      )
      await saveAgentSessionAndPublish(nextSession)
    },
    [saveAgentSessionAndPublish, setSessions]
  )

  const upsertSession = useCallback(
    async (
      session: AgentSession,
      options: { publishListChange?: boolean } = {}
    ) => {
      const nextSessions = sortSessions([
        session,
        ...sessionsRef.current.filter(item => item.id !== session.id),
      ])
      setSessions(nextSessions)
      if (options.publishListChange === false) {
        await saveAgentSession(session)
        return
      }
      await saveAgentSessionAndPublish(session)
    },
    [saveAgentSessionAndPublish, setSessions]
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
      await saveAgentSessionAndPublish(nextSession)
    },
    [saveAgentSessionAndPublish, setSessions]
  )

  const appendSessionMessages = useCallback(
    async (
      sessionId: string,
      nextMessages: AgentChatMessage[],
      options: { persist?: boolean; updateSession?: boolean } = {}
    ) => {
      setMessagesBySessionState(previous => ({
        ...previous,
        [sessionId]: [...(previous[sessionId] ?? []), ...nextMessages],
      }))
      if (options.persist !== false) {
        await saveAgentMessages(sessionId, nextMessages)
      }
      if (options.updateSession !== false) {
        await updateSessionAfterMessages(sessionId, nextMessages)
      }
    },
    [setMessagesBySessionState, updateSessionAfterMessages]
  )

  const removeSessionMessage = useCallback(
    async (
      sessionId: string,
      messageId: string,
      options: { persist?: boolean } = {}
    ) => {
      const nextMessagesBySession = setMessagesBySessionState(previous => ({
        ...previous,
        [sessionId]: (previous[sessionId] ?? []).filter(
          message => message.id !== messageId
        ),
      }))
      const nextMessages = nextMessagesBySession[sessionId] ?? []

      if (options.persist !== false && nextMessages.length) {
        await saveAgentMessages(sessionId, nextMessages)
      }
    },
    [setMessagesBySessionState]
  )

  const replaceSessionMessages = useCallback(
    async (sessionId: string, nextMessages: AgentChatMessage[]) => {
      setMessagesBySessionState(previous => ({
        ...previous,
        [sessionId]: nextMessages,
      }))
      await replaceAgentMessages(sessionId, nextMessages)

      const session = sessionsRef.current.find(item => item.id === sessionId)
      if (!session) {
        return
      }

      const lastMessage = nextMessages[nextMessages.length - 1]
      const firstUserMessage = nextMessages.find(
        message => message.role === 'user' && message.content?.trim()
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
          ...sessionsRef.current.filter(item => item.id !== sessionId),
        ])
      )
      await saveAgentSessionAndPublish(nextSession)
    },
    [saveAgentSessionAndPublish, setMessagesBySessionState, setSessions]
  )

  const updateSessionMessage = useCallback(
    async (
      sessionId: string,
      messageId: string,
      update: (message: AgentChatMessage) => AgentChatMessage,
      options: { persist?: boolean } = {}
    ) => {
      const nextMessagesBySession = setMessagesBySessionState(previous => ({
        ...previous,
        [sessionId]: (previous[sessionId] ?? []).map(message =>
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
      const nextMessagesBySession = setMessagesBySessionState(previous => {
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

  const resetRuntimeSessionFromMessages = useCallback(
    async (sessionId: string, nextMessages: AgentChatMessage[]) => {
      const clientInstanceId = clientInstanceIdRef.current
      if (!clientInstanceId) {
        return
      }

      const runtimeState = await openAgentRuntimeSession(context.projectId, {
        sessionId,
        clientInstanceId,
        system: buildRuntimeSystemPrompt(),
        messages: buildAgentTurnMessages(nextMessages),
        mode: agentMode,
        contextBudget: sessionsRef.current.find(
          session => session.id === sessionId
        )?.contextBudget,
        reset: true,
      })
      setRuntimeSessionState(runtimeState)
      return runtimeState
    },
    [
      agentMode,
      buildRuntimeSystemPrompt,
      context.projectId,
      setRuntimeSessionState,
    ]
  )

  const createNewSession = useCallback(
    async ({ resetInputSettings = true } = {}) => {
      const session = createSession(context.projectId)
      setMessagesBySessionState(previous => ({
        ...previous,
        [session.id]: [],
      }))
      setCurrentSessionId(session.id)
      if (resetInputSettings) {
        const settings = readStoredAgentSettings()
        setPermissionMode(settings.defaultPermissionMode)
        setAgentMode(settings.defaultMode)
      }
      setSessionStatus(session.id, 'idle')
      if (!activeRunSessionIdRef.current) {
        setPendingOperations([])
        continuationRef.current = null
      }
      publishSessionChannelMessage({
        type: 'session-opened',
        sessionId: session.id,
      })
      await upsertSession(session)
      return session.id
    },
    [
      context.projectId,
      publishSessionChannelMessage,
      setMessagesBySessionState,
      setSessionStatus,
      upsertSession,
    ]
  )

  const forkSessionThroughMessage = useCallback(
    async (messageId: string) => {
      if (activeRunSessionIdRef.current) {
        return null
      }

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

      await upsertSession(forkedSession, { publishListChange: false })
      setMessagesBySessionState(previous => ({
        ...previous,
        [forkedSession.id]: forkedMessages,
      }))
      await saveAgentMessages(forkedSession.id, forkedMessages)
      setCurrentSessionId(forkedSession.id)
      setSessionStatus(forkedSession.id, 'idle')
      if (!activeRunSessionIdRef.current) {
        setPendingOperations([])
        continuationRef.current = null
      }
      publishSessionChannelMessage({
        type: 'session-opened',
        sessionId: forkedSession.id,
      })
      publishSessionChannelMessage({
        type: 'session-list-changed',
        sessionId: forkedSession.id,
      })
      return forkedSession.id
    },
    [
      context.projectId,
      currentSessionId,
      publishSessionChannelMessage,
      setMessagesBySessionState,
      setSessionStatus,
      upsertSession,
    ]
  )

  const selectSession = useCallback(
    async (sessionId: string) => {
      if (lockedSessionIdsRef.current.has(sessionId)) {
        return
      }

      const existingMessages = messagesBySession[sessionId]
      if (existingMessages) {
        if (activeRunSessionIdRef.current === sessionId) {
          setCurrentSessionId(sessionId)
          return
        }
        const resolved = resolveExpiredPendingDiffs(existingMessages)
        if (resolved.changed) {
          setMessagesBySessionState(previous => ({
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
      setMessagesBySessionState(previous => ({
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
    const currentSessionIsRunning =
      !!currentSessionId &&
      activeRunSessionIdRef.current === currentSessionId

    if (currentSession?.messageCount === 0 && !currentSessionIsRunning) {
      const sessionId = currentSession.id
      const nextSessions = sessionsRef.current.filter(
        session => session.id !== sessionId
      )
      setSessions(nextSessions)
      setMessagesBySessionState(previous => {
        const { [sessionId]: _removedSession, ...remaining } = previous
        return remaining
      })
      void deleteAgentSessionAndPublish(sessionId)
    } else if (currentSessionId && !currentSessionIsRunning) {
      const messages = messagesBySessionRef.current[currentSessionId] ?? []
      const resolved = resolveExpiredPendingDiffs(messages)
      if (resolved.changed) {
        setMessagesBySessionState(previous => ({
          ...previous,
          [currentSessionId]: resolved.messages,
        }))
        void saveAgentMessages(currentSessionId, resolved.messages)
      }
    }

    setCurrentSessionId(null)
  }, [
    currentSession,
    currentSessionId,
    deleteAgentSessionAndPublish,
    setMessagesBySessionState,
    setSessions,
  ])

  const deleteSession = useCallback(
    (sessionId: string) => {
      if (
        lockedSessionIdsRef.current.has(sessionId) ||
        activeRunSessionIdRef.current === sessionId
      ) {
        return
      }

      const nextSessions = sessionsRef.current.filter(
        session => session.id !== sessionId
      )
      setSessions(nextSessions)
      setMessagesBySessionState(previous => {
        const { [sessionId]: _removedSession, ...remaining } = previous
        return remaining
      })

      if (currentSessionId === sessionId) {
        setCurrentSessionId(null)
      }

      const { [sessionId]: _removedStatus, ...remainingStatuses } =
        statusBySessionRef.current
      statusBySessionRef.current = remainingStatuses
      setStatusBySessionState(remainingStatuses)

      void deleteAgentSessionAndPublish(sessionId)
    },
    [currentSessionId, deleteAgentSessionAndPublish, setSessions]
  )

  const sendMessage = useCallback(
    async (
      content: string,
      options: {
        historyMessages?: AgentChatMessage[]
        attachments?: AgentEncodedVisualAttachment[]
      } = {}
    ) => {
      const trimmed = content.trim()
      const encodedAttachments = options.attachments ?? []
      const attachments: AgentVisualAttachment[] = encodedAttachments.map(
        ({ dataUrl: _dataUrl, ...attachment }) => attachment
      )
      if (
        (!trimmed && attachments.length === 0) ||
        status === 'running' ||
        status === 'cancelling' ||
        status === 'applying' ||
        status === 'waiting_patch_conflict' ||
        activeRunSessionIdRef.current !== null ||
        (currentSessionId && lockedSessionIdsRef.current.has(currentSessionId))
      ) {
        return
      }

      const sessionId =
        currentSessionId ??
        (await createNewSession({ resetInputSettings: false }))
      const nextRunId = createId('run')
      const turnId = createId('turn')
      const turnOrigin: AgentTurnOrigin = {
        kind: 'agent-turn',
        sessionId,
        turnId,
        runId: nextRunId,
        timestamp: Date.now(),
      }
      const userMessage: AgentChatMessage = {
        id: createId('msg'),
        agentTurnId: turnId,
        role: 'user',
        kind: 'text',
        content: trimmed,
        attachments,
        createdAt: now(),
      }
      let abortController = new AbortController()
      const appliedPatchCallIds = new Set<string>()
      const nextMessages: AgentTurnMessage[] = buildAgentTurnMessages(
        [userMessage],
        { [userMessage.id]: encodedAttachments }
      )
      const appliedOperations: AgentOperation[] = []
      let compileAttemptCount = 0
      let latestCompileResult: AgentCompileResult | null = null
      let compileLimitReached = false
      let stripImageInputsAfterNextRun = false
      const createTurnMessage = (
        message: Omit<AgentChatMessage, 'agentTurnId'>
      ): AgentChatMessage => ({
        ...message,
        agentTurnId: turnId,
      })
      let pendingThinkingMessageId: string | null = null
      let pendingReasoningSummary = ''
      const appendPendingThinkingMessage = async () => {
        if (pendingThinkingMessageId) {
          return
        }

        const messageId = createId('msg')
        pendingThinkingMessageId = messageId
        pendingReasoningSummary = ''
        await appendSessionMessages(
          sessionId,
          [
            createTurnMessage({
              id: messageId,
              role: 'assistant',
              kind: 'thinking',
              content: '',
              createdAt: now(),
            }),
          ],
          { persist: false, updateSession: false }
        )
      }
      const appendReasoningSummaryDelta = async (delta: string) => {
        await appendPendingThinkingMessage()
        pendingReasoningSummary += delta
        await updateSessionMessage(
          sessionId,
          pendingThinkingMessageId as string,
          message => ({
            ...message,
            content: pendingReasoningSummary,
          }),
          { persist: false }
        )
      }
      const settlePendingThinkingMessage = async () => {
        if (!pendingThinkingMessageId) {
          return
        }

        const messageId = pendingThinkingMessageId
        const reasoningSummary = pendingReasoningSummary.trim()
        pendingThinkingMessageId = null
        pendingReasoningSummary = ''
        if (!reasoningSummary) {
          await removeSessionMessage(sessionId, messageId, { persist: false })
          return null
        }

        await updateSessionMessage(
          sessionId,
          messageId,
          message => ({
            ...message,
            kind: 'reasoning',
            content: reasoningSummary,
          }),
          { persist: false }
        )
        return messageId
      }
      const updatePatchConflictPrompt = async (
        messageId: string,
        status: 'retrying' | 'cancelled'
      ) => {
        await updateSessionMessage(
          sessionId,
          messageId,
          message => ({
            ...message,
            patchConflict: message.patchConflict
              ? {
                  ...message.patchConflict,
                  status,
                }
              : undefined,
          }),
          { persist: false }
        )
      }

      tools.beginAgentTurn(turnOrigin)
      setRunId(nextRunId)
      setSessionStatus(sessionId, 'running')
      abortControllerRef.current = abortController
      continuationRef.current = null
      setPendingOperations([])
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
                system: buildRuntimeSystemPrompt(),
                messages: buildAgentTurnMessages(options.historyMessages),
                mode: agentMode,
                contextBudget: sessionsRef.current.find(
                  session => session.id === sessionId
                )?.contextBudget,
              }
            )
            setRuntimeSessionState(runtimeState)
          }
        } else {
          await appendSessionMessages(sessionId, [userMessage])
        }

        const runLoop = async (startStep: number): Promise<void> => {
          let step = startStep
          while (true) {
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
                let streamAccepted = false
                let hasStreamedOutput = false
                const toolStatusMessageIds = new Map<string, string>()
                let doneResponse: StreamedTurnResponse | null = null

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
                  await settlePendingThinkingMessage()

                  streamedMessageId = createId('msg')
                  await appendSessionMessages(sessionId, [
                    createTurnMessage({
                      id: streamedMessageId,
                      role: 'assistant',
                      kind: 'text',
                      content: '',
                      phase,
                      createdAt: now(),
                    }),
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
                    message => ({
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
                    createTurnMessage({
                      id: messageId,
                      role: 'assistant',
                      kind: 'status',
                      content: '',
                      toolActivities: [activity],
                      createdAt: now(),
                    }),
                  ])
                }

                const handleStreamEvent = async (event: AgentStreamEvent) => {
                  if (event.type === 'start') {
                    streamAccepted = true
                    return
                  }

                  if (event.type === 'text_delta') {
                    hasStreamedOutput = true
                    if (suppressStreamedText) {
                      return
                    }
                    const phase = event.phase ?? streamedPhase ?? 'commentary'
                    await appendStreamedText(phase, event.delta)
                    return
                  }

                  if (event.type === 'reasoning_delta') {
                    hasStreamedOutput = true
                    await appendReasoningSummaryDelta(event.delta)
                    return
                  }

                  if (event.type === 'tool_call') {
                    hasStreamedOutput = true
                    await settlePendingThinkingMessage()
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
                    hasStreamedOutput = true
                    await settlePendingThinkingMessage()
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
                    hasStreamedOutput = true
                    await settlePendingThinkingMessage()
                    doneResponse = event
                    if (streamedMessageId && event.phase === 'final_answer') {
                      streamedPhase = 'final_answer'
                      await updateSessionMessage(
                        sessionId,
                        streamedMessageId,
                        message => ({
                          ...message,
                          phase: 'final_answer',
                        }),
                        { persist: false }
                      )
                    }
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
                        ownerClientId: runtimeSessionRef.current?.ownerClientId,
                        isOwner: runtimeSessionRef.current?.isOwner ?? true,
                        contextBudget:
                          event.contextBudget ??
                          runtimeSessionRef.current?.contextBudget,
                      })
                    }
                    return
                  }

                  if (event.type === 'error') {
                    throw new AgentRuntimeError({
                      errorType: event.code ?? 'agent_stream_error',
                      recoverability: event.recoverability ?? 'retryable',
                      message: event.message,
                      code: event.code,
                    })
                  }

                  if (event.type === 'cancelled') {
                    throw new DOMException('Agent run cancelled.', 'AbortError')
                  }
                }

                await appendPendingThinkingMessage()
                await withRetry(
                  () =>
                    runAgentTurnStream(
                      context.projectId,
                      {
                        sessionId,
                        clientInstanceId: clientInstanceIdRef.current as string,
                        stateVersion: runtimeSessionRef.current?.stateVersion,
                        messages: nextMessages,
                        mode: agentMode,
                        aiConfig: {
                          modelId: agentSettings.defaultModelId,
                        },
                        stripImageInputsAfterRun:
                          stripImageInputsAfterNextRun || undefined,
                      },
                      handleStreamEvent,
                      abortController.signal
                    ),
                  {
                    signal: abortController.signal,
                    shouldRetry: () => !streamAccepted && !hasStreamedOutput,
                  }
                )
                stripImageInputsAfterNextRun = false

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
            await settlePendingThinkingMessage()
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
                createTurnMessage({
                  id: messageId,
                  role: 'assistant',
                  kind: 'status',
                  content: '',
                  toolActivities: [activity],
                  createdAt: now(),
                }),
              ])
              return messageId
            }

            for (const toolCall of response.toolCalls ?? []) {
              const statusMessageId = await ensureToolStatusMessage({
                id: toolCall.id,
                name: toolCall.name,
                input: toolCall.input,
                status: 'running',
              })
              await updateSessionMessage(
                sessionId,
                statusMessageId,
                message => ({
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
                if (
                  agentMode === 'compile' &&
                  toolCall.name === 'compileLatex' &&
                  compileAttemptCount >= MAX_COMPILE_MODE_COMPILE_ATTEMPTS
                ) {
                  result = buildCompileLimitResult(latestCompileResult)
                  compileLimitReached = true
                } else {
                  const runToolCall = () =>
                    tools.runToolCall(toolCall, {
                      preview:
                        permissionMode === 'interactive' &&
                        toolCall.name === 'editSummary',
                      signal: abortController.signal,
                    })
                  result = isRetrySafeTool(toolCall.name)
                    ? await withRetry(runToolCall, {
                        signal: abortController.signal,
                      })
                    : await runToolCall()
                  if (
                    agentMode === 'compile' &&
                    toolCall.name === 'compileLatex'
                  ) {
                    compileAttemptCount += 1
                    latestCompileResult = result as AgentCompileResult
                    if (
                      compileAttemptCount >=
                        MAX_COMPILE_MODE_COMPILE_ATTEMPTS &&
                      !isSuccessfulCompileResult(latestCompileResult)
                    ) {
                      result = buildCompileLimitResult(latestCompileResult)
                      latestCompileResult = result
                      compileLimitReached = true
                    }
                  }
                }
              } catch (error) {
                if (
                  error instanceof DOMException &&
                  error.name === 'AbortError'
                ) {
                  throw error
                }
                const info = classifyAgentError(error)
                agentError('tool call failed', error)
                await updateSessionMessage(
                  sessionId,
                  statusMessageId,
                  message => ({
                    ...message,
                    toolActivities: completeToolActivity(
                      message.toolActivities,
                      toolCall.id,
                      'failed'
                    ),
                  }),
                  { persist: false }
                )
                if (
                  info.recoverability === 'fatal' ||
                  info.recoverability === 'retry_exhausted' ||
                  info.recoverability === 'retryable'
                ) {
                  throw toAgentRuntimeError(error)
                }
                stepHadFailedToolResult = true
                nextMessages.push(
                  toToolMessage(toolCall.name, toolCall.id, {
                    ...buildAgentToolFailureOutput(error, {
                      toolName: toolCall.name,
                    }),
                  })
                )
                if (
                  toolCall.name === 'editSummary' &&
                  isPatchConflictError(info.errorType)
                ) {
                  const promptMessageId = createId('msg')
                  const blockId =
                    typeof toolCall.input.blockId === 'string'
                      ? toolCall.input.blockId
                      : ''
                  await appendSessionMessages(sessionId, [
                    createTurnMessage({
                      id: promptMessageId,
                      role: 'assistant',
                      kind: 'status',
                      content: t('agent_context_changed_before_edit'),
                      patchConflict: {
                        id: toolCall.id,
                        path: blockId ? `/summary/${blockId}` : '/summary',
                        status: 'pending',
                      },
                      createdAt: now(),
                    }),
                  ])
                  await flushSessionMessages(sessionId)
                  setPendingOperations(appliedOperations)
                  setStatus('waiting_patch_conflict')
                  abortControllerRef.current = null
                  continuationRef.current = {
                    type: 'patch_conflict',
                    sessionId,
                    resume: async () => {
                      const nextRunId = createId('run')
                      continuationRef.current = null
                      await updatePatchConflictPrompt(
                        promptMessageId,
                        'retrying'
                      )
                      abortController = new AbortController()
                      setRunId(nextRunId)
                      setStatus('running')
                      abortControllerRef.current = abortController
                      tools.beginAgentTurn(turnOrigin)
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
                          createTurnMessage({
                            id: createId('msg'),
                            role: 'system',
                            kind: 'error',
                            content: buildAgentRunErrorMessage(error),
                            createdAt: now(),
                          }),
                        ])
                        await flushSessionMessages(sessionId)
                        await resetRuntimeSessionFromMessages(
                          sessionId,
                          messagesBySessionRef.current[sessionId] ?? []
                        )
                        setPendingOperations(appliedOperations)
                        setStatus(aborted ? 'cancelled' : 'error')
                        abortControllerRef.current = null
                      } finally {
                        tools.endAgentTurn()
                      }
                    },
                    cancel: async () => {
                      continuationRef.current = null
                      await updatePatchConflictPrompt(
                        promptMessageId,
                        'cancelled'
                      )
                      await appendSessionMessages(sessionId, [
                        createTurnMessage({
                          id: createId('msg'),
                          role: 'assistant',
                          kind: 'text',
                          content: t('agent_stopped_context_changed'),
                          phase: 'final_answer',
                          createdAt: now(),
                        }),
                      ])
                      await flushSessionMessages(sessionId)
                      await resetRuntimeSessionFromMessages(
                        sessionId,
                        messagesBySessionRef.current[sessionId] ?? []
                      )
                      setPendingOperations(appliedOperations)
                      setStatus('cancelled')
                      abortControllerRef.current = null
                    },
                  }
                  return
                }
                continue
              }
              await updateSessionMessage(
                sessionId,
                statusMessageId,
                message => ({
                  ...message,
                  ...(toolCall.name === 'compileLatex'
                    ? { compileResult: result as AgentCompileResult }
                    : {}),
                  toolActivities: completeToolActivity(
                    message.toolActivities,
                    toolCall.id
                  ),
                }),
                { persist: false }
              )
              const rawOperation =
                result && typeof result === 'object' && 'operation' in result
                  ? (result.operation as AgentOperation)
                  : null
              const operation =
                rawOperation && permissionMode !== 'interactive'
                  ? markAutonomousOperationApproved(rawOperation)
                  : rawOperation
              if (operation && operation !== rawOperation) {
                result = { ...result, operation }
              }
              if (operation) {
                appliedOperations.push(operation)
              }
              if (
                !(
                  permissionMode === 'interactive' &&
                  operation?.status === 'proposed'
                )
              ) {
                const toolResultForModel =
                  toolCall.name === 'compileLatex'
                    ? toModelCompileResult(result as AgentCompileResult)
                    : isVisualAnalysisTool(toolCall.name) &&
                        isVisualAnalysisRuntimeResult(result)
                      ? toModelVisualAnalysisResult(result)
                      : result
                nextMessages.push(
                  toToolMessage(toolCall.name, toolCall.id, toolResultForModel)
                )
                if (
                  isVisualAnalysisTool(toolCall.name) &&
                  isVisualAnalysisRuntimeResult(result)
                ) {
                  nextMessages.push({
                    role: 'user',
                    content: result.visualMessage.content,
                  })
                  stripImageInputsAfterNextRun = true
                }
              }
            }

            if (compileLimitReached) {
              await appendSessionMessages(sessionId, [
                createTurnMessage({
                  id: createId('msg'),
                  role: 'assistant',
                  kind: 'text',
                  content: `Stopped after ${MAX_COMPILE_MODE_COMPILE_ATTEMPTS} LaTeX compile attempts without reaching a successful PDF build.`,
                  phase: 'final_answer',
                  createdAt: now(),
                }),
              ])
              await settleSessionRunningToolActivities(sessionId, 'failed')
              await flushSessionMessages(sessionId)
              setPendingOperations(appliedOperations)
              setStatus('completed')
              abortControllerRef.current = null
              return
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
                message => ({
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
                const rawOperation = await tools.applyPatchCall(patchCall, {
                  preview: permissionMode === 'interactive',
                })
                const operation =
                  permissionMode !== 'interactive'
                    ? markAutonomousOperationApproved(rawOperation)
                    : rawOperation
                await updateSessionMessage(
                  sessionId,
                  statusMessageId,
                  message => ({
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
                const info = classifyAgentError(error)
                await updateSessionMessage(
                  sessionId,
                  statusMessageId,
                  message => ({
                    ...message,
                    toolActivities: completeToolActivity(
                      message.toolActivities,
                      patchCall.id,
                      'failed'
                    ),
                  }),
                  { persist: false }
                )
                if (
                  info.recoverability === 'fatal' ||
                  info.recoverability === 'retry_exhausted' ||
                  info.recoverability === 'retryable'
                ) {
                  throw toAgentRuntimeError(error)
                }
                stepHadFailedToolResult = true
                const failureOutput = buildAgentToolFailureOutput(error, {
                  path: patchCall.operation.path,
                  suggestion: getPatchFailureSuggestion(info.errorType),
                })
                nextMessages.push(
                  toToolMessage('apply_patch', patchCall.id, failureOutput)
                )
                if (isPatchConflictError(info.errorType)) {
                  const promptMessageId = createId('msg')
                  await appendSessionMessages(sessionId, [
                    createTurnMessage({
                      id: promptMessageId,
                      role: 'assistant',
                      kind: 'status',
                      content: t('agent_context_changed_before_edit'),
                      patchConflict: {
                        id: patchCall.id,
                        path: patchCall.operation.path,
                        status: 'pending',
                      },
                      createdAt: now(),
                    }),
                  ])
                  await flushSessionMessages(sessionId)
                  setPendingOperations(appliedOperations)
                  setStatus('waiting_patch_conflict')
                  abortControllerRef.current = null
                  continuationRef.current = {
                    type: 'patch_conflict',
                    sessionId,
                    resume: async () => {
                      const nextRunId = createId('run')
                      continuationRef.current = null
                      await updatePatchConflictPrompt(
                        promptMessageId,
                        'retrying'
                      )
                      abortController = new AbortController()
                      setRunId(nextRunId)
                      setStatus('running')
                      abortControllerRef.current = abortController
                      tools.beginAgentTurn(turnOrigin)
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
                          createTurnMessage({
                            id: createId('msg'),
                            role: 'system',
                            kind: 'error',
                            content: buildAgentRunErrorMessage(error),
                            createdAt: now(),
                          }),
                        ])
                        await flushSessionMessages(sessionId)
                        await resetRuntimeSessionFromMessages(
                          sessionId,
                          messagesBySessionRef.current[sessionId] ?? []
                        )
                        setPendingOperations(appliedOperations)
                        setStatus(aborted ? 'cancelled' : 'error')
                        abortControllerRef.current = null
                      } finally {
                        tools.endAgentTurn()
                      }
                    },
                    cancel: async () => {
                      continuationRef.current = null
                      await updatePatchConflictPrompt(
                        promptMessageId,
                        'cancelled'
                      )
                      await appendSessionMessages(sessionId, [
                        createTurnMessage({
                          id: createId('msg'),
                          role: 'assistant',
                          kind: 'text',
                          content: t('agent_stopped_context_changed'),
                          phase: 'final_answer',
                          createdAt: now(),
                        }),
                      ])
                      await flushSessionMessages(sessionId)
                      await resetRuntimeSessionFromMessages(
                        sessionId,
                        messagesBySessionRef.current[sessionId] ?? []
                      )
                      setPendingOperations(appliedOperations)
                      setStatus('cancelled')
                      abortControllerRef.current = null
                    },
                  }
                  return
                }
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
                  message => ({
                    ...message,
                    operations: [...(message.operations ?? []), operation],
                  })
                )
              }

              if (
                permissionMode === 'interactive' &&
                stepOperations.some(
                  operation => operation.status === 'proposed'
                )
              ) {
                await flushSessionMessages(sessionId)
                setPendingOperations(appliedOperations)
                setStatus('waiting_confirmation')
                abortControllerRef.current = null
                continuationRef.current = {
                  type: 'review',
                  sessionId,
                  recordReview: (operationId, reviewDecision, nextStatus) => {
                    const operation = appliedOperations.find(
                      item => item.id === operationId
                    )
                    if (!operation) {
                      return
                    }

                    operation.reviewDecision = reviewDecision
                    operation.status = nextStatus
                    nextMessages.push(
                      toToolMessage(getReviewToolName(operation), operationId, {
                        status:
                          reviewDecision === 'approved'
                            ? 'completed'
                            : 'rejected',
                        operation,
                      })
                    )
                  },
                  recordFailure: (operation, error) => {
                    const info = classifyAgentError(error)
                    nextMessages.push(
                      toToolMessage(
                        getReviewToolName(operation),
                        operation.id,
                        {
                          ...buildAgentToolFailureOutput(error, {
                            path: operation.diffTarget?.absolutePath,
                            suggestion: getPatchFailureSuggestion(
                              info.errorType
                            ),
                          }),
                        }
                      )
                    )
                  },
                  resume: async () => {
                    const nextRunId = createId('run')
                    abortController = new AbortController()
                    setRunId(nextRunId)
                    setStatus('running')
                    abortControllerRef.current = abortController
                    continuationRef.current = null
                    tools.beginAgentTurn(turnOrigin)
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
                        createTurnMessage({
                          id: createId('msg'),
                          role: 'system',
                          kind: 'error',
                          content: buildAgentRunErrorMessage(error),
                          createdAt: now(),
                        }),
                      ])
                      await flushSessionMessages(sessionId)
                      await resetRuntimeSessionFromMessages(
                        sessionId,
                        messagesBySessionRef.current[sessionId] ?? []
                      )
                      setPendingOperations(appliedOperations)
                      setStatus(aborted ? 'cancelled' : 'error')
                      abortControllerRef.current = null
                    } finally {
                      tools.endAgentTurn()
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
                  createTurnMessage({
                    id: createId('msg'),
                    role: 'assistant',
                    kind: 'text',
                    content: t('agent_done'),
                    phase: 'final_answer',
                    createdAt: now(),
                  }),
                ])
              }
              const nextStatus =
                permissionMode === 'interactive' &&
                appliedOperations.some(
                  operation => operation.status === 'proposed'
                )
                  ? 'waiting_confirmation'
                  : 'completed'
              await flushSessionMessages(sessionId)
              setPendingOperations(appliedOperations)
              setStatus(nextStatus)
              abortControllerRef.current = null
              return
            }
            step += 1
          }
        }

        await runLoop(0)
      } catch (error) {
        agentError('sendMessage failed', error)
        await settlePendingThinkingMessage()
        if (error instanceof DOMException && error.name === 'AbortError') {
          await settleSessionRunningToolActivities(sessionId, 'completed')
          await appendSessionMessages(sessionId, [
            createTurnMessage({
              id: createId('msg'),
              role: 'system',
              kind: 'error',
              content: buildAgentRunErrorMessage(error),
              createdAt: now(),
            }),
          ])
          await flushSessionMessages(sessionId)
          await resetRuntimeSessionFromMessages(
            sessionId,
            messagesBySessionRef.current[sessionId] ?? []
          )
          setPendingOperations([])
          setStatus('cancelled')
          return
        }

        await settleSessionRunningToolActivities(sessionId, 'failed')
        await appendSessionMessages(sessionId, [
          createTurnMessage({
            id: createId('msg'),
            role: 'system',
            kind: 'error',
            content: buildAgentRunErrorMessage(error),
            createdAt: now(),
          }),
        ])
        await flushSessionMessages(sessionId)
        await resetRuntimeSessionFromMessages(
          sessionId,
          messagesBySessionRef.current[sessionId] ?? []
        )
        setPendingOperations(appliedOperations)
        setStatus('error')
      } finally {
        abortControllerRef.current = null
        tools.endAgentTurn()
      }
    },
    [
      agentMode,
      agentPromptSettings,
      agentSettings.defaultModelId,
      appendSessionMessages,
      buildRuntimeSystemPrompt,
      context,
      createNewSession,
      currentSessionId,
      flushSessionMessages,
      permissionMode,
      removeSessionMessage,
      setRuntimeSessionState,
      setSessionStatus,
      status,
      tools,
      replaceSessionMessages,
      resetRuntimeSessionFromMessages,
      settleSessionRunningToolActivities,
      updateSessionContextBudget,
      updateSessionMessage,
    ]
  )

  const editLastUserMessage = useCallback(
    async (content: string) => {
      if (
        !currentSessionId ||
        activeRunSessionIdRef.current !== null ||
        lockedSessionIdsRef.current.has(currentSessionId) ||
        status === 'running' ||
        status === 'cancelling' ||
        status === 'applying' ||
        status === 'waiting_confirmation' ||
        status === 'waiting_patch_conflict'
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

  const reviewOperation = useCallback(
    async (operationId: string, reviewDecision: 'approved' | 'rejected') => {
      if (
        status !== 'waiting_confirmation' ||
        (currentSessionId && lockedSessionIdsRef.current.has(currentSessionId))
      ) {
        return false
      }

      const operation = pendingOperations.find(item => item.id === operationId)
      if (!operation) {
        return false
      }

      const shouldApplyReviewedOperation =
        reviewDecision === 'approved' && operation.status === 'proposed'
      const nextStatus = reviewDecision === 'approved' ? 'applied' : 'skipped'
      const updateReviewedOperation = () => {
        setPendingOperations(prev =>
          prev.map(item => {
            if (item.id === operationId) {
              return { ...item, reviewDecision, status: nextStatus }
            }
            if (
              reviewDecision === 'rejected' &&
              item.status === 'proposed' &&
              (item.reviewDecision ?? 'pending') === 'pending'
            ) {
              return { ...item, reviewDecision: 'rejected', status: 'skipped' }
            }
            return item
          })
        )

        if (!currentSessionId) {
          return undefined
        }

        const nextMessages = (messagesBySession[currentSessionId] ?? []).map(
          message =>
            message.operations?.some(
              item =>
                item.id === operationId ||
                (reviewDecision === 'rejected' &&
                  item.status === 'proposed' &&
                  (item.reviewDecision ?? 'pending') === 'pending')
            )
              ? {
                  ...message,
                  operations: message.operations.map(item => {
                    if (item.id === operationId) {
                      return {
                        ...item,
                        reviewDecision,
                        status: nextStatus,
                      }
                    }
                    if (
                      reviewDecision === 'rejected' &&
                      item.status === 'proposed' &&
                      (item.reviewDecision ?? 'pending') === 'pending'
                    ) {
                      return {
                        ...item,
                        reviewDecision: 'rejected',
                        status: 'skipped',
                      }
                    }
                    return item
                  }),
                }
              : message
        )

        setMessagesBySessionState(previous => ({
          ...previous,
          [currentSessionId]: nextMessages,
        }))

        return nextMessages
      }

      try {
        if (shouldApplyReviewedOperation) {
          await tools.applyReviewedOperation(operation)
        }

        const nextMessages = updateReviewedOperation()
        if (currentSessionId && nextMessages) {
          await saveAgentMessages(currentSessionId, nextMessages)
        }

        const continuation = continuationRef.current
        if (
          continuation?.type === 'review' &&
          continuation.sessionId === currentSessionId
        ) {
          continuation.recordReview(operationId, reviewDecision, nextStatus)
          if (reviewDecision === 'rejected') {
            continuationRef.current = null
            if (nextMessages) {
              await resetRuntimeSessionFromMessages(
                currentSessionId,
                nextMessages
              )
            }
            setStatus('cancelled')
            return true
          }
          const hasPendingProposedOperation = nextMessages?.some(message =>
            message.operations?.some(
              item =>
                item.status === 'proposed' &&
                (item.reviewDecision ?? 'pending') === 'pending'
            )
          )
          if (!hasPendingProposedOperation) {
            await continuation.resume()
          }
        }
        if (reviewDecision === 'rejected') {
          if (currentSessionId && nextMessages) {
            await resetRuntimeSessionFromMessages(
              currentSessionId,
              nextMessages
            )
          }
          setStatus('cancelled')
        }
        return true
      } catch (error) {
        if (!currentSessionId) {
          return false
        }

        if (reviewDecision === 'rejected') {
          return false
        }

        const info = classifyAgentError(error)
        const continuation = continuationRef.current
        if (
          isPatchConflictError(info.errorType) &&
          continuation?.type === 'review' &&
          continuation.sessionId === currentSessionId
        ) {
          operation.status = 'conflict'
          operation.error = info.message
          continuation.recordFailure(operation, error)
          const promptMessageId = createId('msg')
          const path =
            operation.diffTarget?.absolutePath ??
            (operation.type === 'patch-doc' ? operation.path : 'source')
          const nextMessages = (
            messagesBySessionRef.current[currentSessionId] ?? []
          ).map(message =>
            message.operations?.some(item => item.id === operationId)
              ? {
                  ...message,
                  operations: message.operations.map(item =>
                    item.id === operationId
                      ? {
                          ...item,
                          status: 'conflict' as const,
                          error: info.message,
                        }
                      : item
                  ),
                }
              : message
          )

          setPendingOperations(previous =>
            previous.map(item =>
              item.id === operationId
                ? {
                    ...item,
                    status: 'conflict' as const,
                    error: info.message,
                  }
                : item
            )
          )
          setMessagesBySessionState(previous => ({
            ...previous,
            [currentSessionId]: nextMessages,
          }))
          await saveAgentMessages(currentSessionId, nextMessages)
          await appendSessionMessages(currentSessionId, [
            {
              id: promptMessageId,
              role: 'assistant',
              kind: 'status',
              content: t('agent_context_changed_before_edit'),
              patchConflict: {
                id: operationId,
                path,
                status: 'pending',
              },
              createdAt: now(),
              agentTurnId: operation.origin?.turnId,
            },
          ])
          await flushSessionMessages(currentSessionId)
          setStatus('waiting_patch_conflict')
          continuationRef.current = {
            type: 'patch_conflict',
            sessionId: currentSessionId,
            resume: async () => {
              continuationRef.current = null
              await updateSessionMessage(
                currentSessionId,
                promptMessageId,
                message => ({
                  ...message,
                  patchConflict: message.patchConflict
                    ? {
                        ...message.patchConflict,
                        status: 'retrying',
                      }
                    : undefined,
                }),
                { persist: false }
              )
              await continuation.resume()
            },
            cancel: async () => {
              continuationRef.current = null
              await updateSessionMessage(
                currentSessionId,
                promptMessageId,
                message => ({
                  ...message,
                  patchConflict: message.patchConflict
                    ? {
                        ...message.patchConflict,
                        status: 'cancelled',
                      }
                    : undefined,
                }),
                { persist: false }
              )
              await appendSessionMessages(currentSessionId, [
                {
                  id: createId('msg'),
                  role: 'assistant',
                  kind: 'text',
                  content: t('agent_stopped_context_changed'),
                  phase: 'final_answer',
                  createdAt: now(),
                  agentTurnId: operation.origin?.turnId,
                },
              ])
              await flushSessionMessages(currentSessionId)
              await resetRuntimeSessionFromMessages(
                currentSessionId,
                messagesBySessionRef.current[currentSessionId] ?? []
              )
              setStatus('cancelled')
            },
          }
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
                : t('agent_patch_document_changed'),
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
      resetRuntimeSessionFromMessages,
      setMessagesBySessionState,
      status,
      tools,
      updateSessionMessage,
    ]
  )

  const continuePatchConflict = useCallback(async () => {
    const continuation = continuationRef.current
    if (
      !currentSessionId ||
      lockedSessionIdsRef.current.has(currentSessionId) ||
      continuation?.type !== 'patch_conflict' ||
      continuation.sessionId !== currentSessionId
    ) {
      return false
    }

    await continuation.resume()
    return true
  }, [currentSessionId])

  const cancelPatchConflict = useCallback(async () => {
    const continuation = continuationRef.current
    if (
      !currentSessionId ||
      lockedSessionIdsRef.current.has(currentSessionId) ||
      continuation?.type !== 'patch_conflict' ||
      continuation.sessionId !== currentSessionId
    ) {
      return false
    }

    await continuation.cancel()
    return true
  }, [currentSessionId])

  const rollbackLatestTurn = useCallback(async () => {
    if (
      !currentSessionId ||
      (activeRunSessionIdRef.current !== null &&
        activeRunSessionIdRef.current !== currentSessionId) ||
      lockedSessionIdsRef.current.has(currentSessionId) ||
      !latestRollbackableTurnId ||
      status === 'running' ||
      status === 'cancelling' ||
      status === 'applying' ||
      status === 'waiting_confirmation' ||
      status === 'waiting_patch_conflict'
    ) {
      return false
    }

    const sessionMessages = messagesBySessionRef.current[currentSessionId] ?? []
    const operations = getTurnOperations(
      sessionMessages,
      latestRollbackableTurnId
    ).filter(
      (
        operation
      ): operation is AgentOperation & {
        rollback: NonNullable<AgentOperation['rollback']>
      } => operation.status === 'applied' && !!operation.rollback
    )

    if (!operations.length) {
      return false
    }

    setStatus('applying')
    const rollbackRunId = createId('rollback')
    try {
      for (const operation of [...operations].reverse()) {
        await tools.rollbackOperation(
          operation,
          operation.rollback,
          rollbackRunId
        )
      }

      const remainingMessages = sessionMessages.filter(
        message => message.agentTurnId !== latestRollbackableTurnId
      )
      await replaceSessionMessages(currentSessionId, remainingMessages)
      await resetRuntimeSessionFromMessages(currentSessionId, remainingMessages)
      setPendingOperations([])
      setStatus(remainingMessages.length ? 'completed' : 'idle')
      return true
    } catch (error) {
      agentError('rollback latest agent turn failed', error)
      await appendSessionMessages(currentSessionId, [
        {
          id: createId('msg'),
          role: 'system',
          kind: 'error',
          content:
            error instanceof Error ? error.message : t('agent_rollback_failed'),
          createdAt: now(),
        },
      ])
      setStatus('error')
      return false
    }
  }, [
    appendSessionMessages,
    currentSessionId,
    latestRollbackableTurnId,
    replaceSessionMessages,
    resetRuntimeSessionFromMessages,
    status,
    tools,
  ])

  const cancelRun = useCallback(async () => {
    if (!currentSessionId) {
      return
    }

    if (abortControllerRef.current) {
      setStatus('cancelling')
      setPendingOperations([])
      abortControllerRef.current.abort()
    }
  }, [currentSessionId])

  return {
    sessions,
    statusBySession,
    activeRunSessionId,
    backgroundRunSessionId,
    lockedSessionIds,
    currentSessionLocked,
    currentSession,
    currentSessionId,
    messages,
    status,
    pendingOperations,
    permissionMode,
    agentMode,
    runtimeSession:
      runtimeSession?.sessionId === currentSessionId ? runtimeSession : null,
    runId,
    latestRollbackableTurnId,
    createNewSession,
    forkSessionThroughMessage,
    rollbackLatestTurn,
    deleteSession,
    selectSession,
    setPermissionMode,
    setAgentMode,
    showSessionList,
    sendMessage,
    editLastUserMessage,
    cancelRun,
    reviewOperation,
    continuePatchConflict,
    cancelPatchConflict,
  }
}
