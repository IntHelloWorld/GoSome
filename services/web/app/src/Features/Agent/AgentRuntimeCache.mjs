const SESSION_TTL_MS = 60 * 60 * 1000
const CLIENT_TIMEOUT_MS = 90 * 1000

const sessions = new Map()

function now() {
  return Date.now()
}

function buildKey({ projectId, userId, sessionId }) {
  return `${projectId}:${userId}:${sessionId}`
}

function getUserId(user) {
  return String(user?._id ?? 'anonymous')
}

function createState({ projectId, userId, sessionId, system, mode }) {
  const timestamp = now()
  return {
    projectId,
    userId,
    sessionId,
    activeClientIds: new Set(),
    clientHeartbeats: new Map(),
    ownerClientId: undefined,
    stateVersion: 1,
    system,
    mode,
    rollingSummary: '',
    recentMessages: [],
    openTasks: [],
    lastUsage: undefined,
    contextWindowTokens: undefined,
    projectContextHash: undefined,
    currentRunId: undefined,
    updatedAt: timestamp,
    expiresAt: timestamp + SESSION_TTL_MS,
  }
}

function cleanupClients(state) {
  const cutoff = now() - CLIENT_TIMEOUT_MS
  for (const [clientId, lastSeenAt] of state.clientHeartbeats.entries()) {
    if (lastSeenAt < cutoff) {
      state.clientHeartbeats.delete(clientId)
      state.activeClientIds.delete(clientId)
      if (state.ownerClientId === clientId) {
        state.ownerClientId = undefined
      }
    }
  }
}

function cleanupExpiredSessions() {
  const timestamp = now()
  for (const [key, state] of sessions.entries()) {
    cleanupClients(state)
    if (
      state.expiresAt < timestamp &&
      state.activeClientIds.size === 0 &&
      !state.currentRunId
    ) {
      sessions.delete(key)
    }
  }
}

function touch(state) {
  const timestamp = now()
  state.updatedAt = timestamp
  state.expiresAt = timestamp + SESSION_TTL_MS
}

function assignOwner(state, clientInstanceId) {
  if (!state.ownerClientId && state.activeClientIds.has(clientInstanceId)) {
    state.ownerClientId = clientInstanceId
  }
}

function publicState(state, clientInstanceId) {
  return {
    sessionId: state.sessionId,
    stateVersion: state.stateVersion,
    ownerClientId: state.ownerClientId,
    isOwner: state.ownerClientId === clientInstanceId,
    contextBudget: state.lastUsage,
  }
}

function getToolCallId(message) {
  return message?.call_id || message?.id
}

function isToolCallMessage(message) {
  return (
    message?.type === 'function_call' ||
    message?.type === 'apply_patch_call'
  )
}

function isToolCallOutputMessage(message) {
  return (
    message?.type === 'function_call_output' ||
    message?.type === 'apply_patch_call_output'
  )
}

function pruneUnansweredToolCalls(messages) {
  const answeredCallIds = new Set()
  const toolCallIds = new Set()

  for (const message of messages) {
    if (isToolCallMessage(message)) {
      const callId = getToolCallId(message)
      if (callId) {
        toolCallIds.add(callId)
      }
    }
    if (isToolCallOutputMessage(message)) {
      const callId = getToolCallId(message)
      if (callId) {
        answeredCallIds.add(callId)
      }
    }
  }

  return messages.filter((message) => {
    if (isToolCallMessage(message)) {
      const callId = getToolCallId(message)
      return !!callId && answeredCallIds.has(callId)
    }
    if (isToolCallOutputMessage(message)) {
      const callId = getToolCallId(message)
      return !!callId && toolCallIds.has(callId)
    }
    return true
  })
}

function stripImageInputsFromRuntimeMessages(messages) {
  let changed = false
  const strippedMessages = messages.map(message => {
    if (!Array.isArray(message?.content)) {
      return message
    }

    const hasImageInput = message.content.some(
      part => part?.type === 'input_image'
    )
    if (!hasImageInput) {
      return message
    }

    changed = true
    const text = message.content
      .filter(part => part?.type === 'input_text' && typeof part.text === 'string')
      .map(part => part.text)
      .join('\n\n')

    return {
      ...message,
      content: text || 'Visual attachments were included in this turn.',
    }
  })

  return { changed, messages: strippedMessages }
}

export function openSession({
  projectId,
  user,
  sessionId,
  clientInstanceId,
  system,
  mode,
  messages,
  contextBudget,
  reset,
}) {
  cleanupExpiredSessions()
  const userId = getUserId(user)
  const key = buildKey({ projectId, userId, sessionId })
  let state = sessions.get(key)
  if (!state) {
    state = createState({ projectId, userId, sessionId, system, mode })
    sessions.set(key, state)
  }

  cleanupClients(state)
  state.activeClientIds.add(clientInstanceId)
  state.clientHeartbeats.set(clientInstanceId, now())
  if (system) {
    state.system = system
  }
  if (mode) {
    state.mode = mode
  }
  if (reset && Array.isArray(messages)) {
    state.recentMessages = messages
    state.currentRunId = undefined
    state.stateVersion += 1
  } else if (Array.isArray(messages) && state.recentMessages.length === 0) {
    state.recentMessages = messages
  }
  if (!state.lastUsage && contextBudget) {
    state.lastUsage = contextBudget
  }
  assignOwner(state, clientInstanceId)
  touch(state)
  return publicState(state, clientInstanceId)
}

export function heartbeatSession({
  projectId,
  user,
  sessionId,
  clientInstanceId,
}) {
  cleanupExpiredSessions()
  const userId = getUserId(user)
  const state = sessions.get(buildKey({ projectId, userId, sessionId }))
  if (!state) {
    return null
  }

  cleanupClients(state)
  state.activeClientIds.add(clientInstanceId)
  state.clientHeartbeats.set(clientInstanceId, now())
  assignOwner(state, clientInstanceId)
  touch(state)
  return publicState(state, clientInstanceId)
}

export function closeSession({
  projectId,
  user,
  sessionId,
  clientInstanceId,
}) {
  cleanupExpiredSessions()
  const userId = getUserId(user)
  const key = buildKey({ projectId, userId, sessionId })
  const state = sessions.get(key)
  if (!state) {
    return { closed: true }
  }

  state.clientHeartbeats.delete(clientInstanceId)
  state.activeClientIds.delete(clientInstanceId)
  if (state.ownerClientId === clientInstanceId) {
    state.ownerClientId = undefined
  }

  cleanupClients(state)
  if (state.activeClientIds.size === 0 && !state.currentRunId) {
    sessions.delete(key)
    return { closed: true }
  }

  touch(state)
  return publicState(state, clientInstanceId)
}

export function getSessionForRun({
  projectId,
  user,
  sessionId,
  clientInstanceId,
}) {
  cleanupExpiredSessions()
  const userId = getUserId(user)
  const state = sessions.get(buildKey({ projectId, userId, sessionId }))
  if (!state) {
    const error = new Error('Agent session cache is not open.')
    error.code = 'SESSION_NOT_OPEN'
    throw error
  }

  cleanupClients(state)
  if (!state.activeClientIds.has(clientInstanceId)) {
    const error = new Error('Agent session is not active in this tab.')
    error.code = 'SESSION_CLIENT_INACTIVE'
    throw error
  }

  assignOwner(state, clientInstanceId)
  if (state.ownerClientId !== clientInstanceId) {
    const error = new Error('Agent session is active in another tab.')
    error.code = 'SESSION_OWNED_BY_ANOTHER_TAB'
    throw error
  }

  if (state.currentRunId) {
    const error = new Error('Agent is already running in this session.')
    error.code = 'RUN_IN_PROGRESS'
    throw error
  }

  state.clientHeartbeats.set(clientInstanceId, now())
  touch(state)
  return state
}

export function startRun(state, runId) {
  state.currentRunId = runId
  touch(state)
}

export function finishRun(
  state,
  { messages, usage, mode, stripImageInputs },
  runId
) {
  if (runId && state.currentRunId !== runId) {
    return false
  }

  state.currentRunId = undefined
  if (mode) {
    state.mode = mode
  }
  if (messages?.length) {
    state.recentMessages = [...state.recentMessages, ...messages]
    if (stripImageInputs) {
      state.recentMessages =
        stripImageInputsFromRuntimeMessages(state.recentMessages).messages
    }
  }
  if (usage) {
    state.lastUsage = usage
  }
  state.stateVersion += 1
  touch(state)
  return true
}

export function failRun(state, runId) {
  if (runId && state.currentRunId !== runId) {
    return
  }

  state.currentRunId = undefined
  const recentMessages = pruneUnansweredToolCalls(state.recentMessages)
  const stripped = stripImageInputsFromRuntimeMessages(recentMessages)
  if (
    recentMessages.length !== state.recentMessages.length ||
    stripped.changed
  ) {
    state.recentMessages = stripped.messages
    state.stateVersion += 1
  }
  touch(state)
}

export default {
  closeSession,
  failRun,
  finishRun,
  getSessionForRun,
  heartbeatSession,
  openSession,
  startRun,
}
