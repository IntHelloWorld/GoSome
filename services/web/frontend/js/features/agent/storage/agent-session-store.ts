import { openDB, type DBSchema } from 'idb'
import type { AgentChatMessage, AgentSession } from '../types/agent'

const DATABASE_NAME = 'overleaf-agent'
const DATABASE_VERSION = 1
const SESSION_STORE = 'sessions'
const MESSAGE_STORE = 'messages'
const PROJECT_ID_INDEX = 'projectId'
const SESSION_ID_INDEX = 'sessionId'

export type StoredAgentMessage = AgentChatMessage & {
  sessionId: string
}

interface AgentSessionDatabase extends DBSchema {
  [SESSION_STORE]: {
    key: string
    value: AgentSession
    indexes: {
      [PROJECT_ID_INDEX]: string
    }
  }
  [MESSAGE_STORE]: {
    key: string
    value: StoredAgentMessage
    indexes: {
      [SESSION_ID_INDEX]: string
    }
  }
}

const databasePromise = openDB<AgentSessionDatabase>(
  DATABASE_NAME,
  DATABASE_VERSION,
  {
    upgrade(database) {
      if (!database.objectStoreNames.contains(SESSION_STORE)) {
        const sessionStore = database.createObjectStore(SESSION_STORE, {
          keyPath: 'id',
        })
        sessionStore.createIndex(PROJECT_ID_INDEX, PROJECT_ID_INDEX)
      }

      if (!database.objectStoreNames.contains(MESSAGE_STORE)) {
        const messageStore = database.createObjectStore(MESSAGE_STORE, {
          keyPath: 'id',
        })
        messageStore.createIndex(SESSION_ID_INDEX, SESSION_ID_INDEX)
      }
    },
  }
)

function sortSessions(sessions: AgentSession[]) {
  return [...sessions].sort((left, right) =>
    right.updatedAt.localeCompare(left.updatedAt)
  )
}

function sortMessages(messages: StoredAgentMessage[]) {
  return [...messages].sort((left, right) =>
    left.createdAt.localeCompare(right.createdAt)
  )
}

export async function listAgentSessions(projectId: string) {
  const database = await databasePromise
  const sessions = await database.getAllFromIndex(
    SESSION_STORE,
    PROJECT_ID_INDEX,
    projectId
  )
  return sortSessions(sessions)
}

export async function saveAgentSession(session: AgentSession) {
  const database = await databasePromise
  await database.put(SESSION_STORE, session)
}

export async function deleteAgentSession(sessionId: string) {
  const database = await databasePromise
  const messageIds = await database.getAllKeysFromIndex(
    MESSAGE_STORE,
    SESSION_ID_INDEX,
    sessionId
  )
  const transaction = database.transaction(
    [SESSION_STORE, MESSAGE_STORE],
    'readwrite'
  )
  const sessionStore = transaction.objectStore(SESSION_STORE)
  const messageStore = transaction.objectStore(MESSAGE_STORE)

  await Promise.all([
    sessionStore.delete(sessionId),
    ...messageIds.map(messageId => messageStore.delete(messageId)),
    transaction.done,
  ])
}

export async function loadAgentMessages(sessionId: string) {
  const database = await databasePromise
  const messages = await database.getAllFromIndex(
    MESSAGE_STORE,
    SESSION_ID_INDEX,
    sessionId
  )
  return sortMessages(messages).map(
    ({ sessionId: _sessionId, ...message }) => message
  )
}

export async function saveAgentMessages(
  sessionId: string,
  messages: AgentChatMessage[]
) {
  const database = await databasePromise
  const transaction = database.transaction(MESSAGE_STORE, 'readwrite')

  await Promise.all([
    ...messages.map(message =>
      transaction.store.put({
        ...message,
        sessionId,
      })
    ),
    transaction.done,
  ])
}

export async function replaceAgentMessages(
  sessionId: string,
  messages: AgentChatMessage[]
) {
  const database = await databasePromise
  const messageIds = await database.getAllKeysFromIndex(
    MESSAGE_STORE,
    SESSION_ID_INDEX,
    sessionId
  )
  const transaction = database.transaction(MESSAGE_STORE, 'readwrite')

  await Promise.all([
    ...messageIds.map(messageId => transaction.store.delete(messageId)),
    ...messages.map(message =>
      transaction.store.put({
        ...message,
        sessionId,
      })
    ),
    transaction.done,
  ])
}
