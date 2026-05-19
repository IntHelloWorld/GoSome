import { z } from 'zod'
import logger from '@overleaf/logger'
import { expressify } from '@overleaf/promise-utils'
import AgentService from './AgentService.mjs'
import AgentRuntimeCache from './AgentRuntimeCache.mjs'

const MAX_MESSAGES = 200
const MAX_CONTENT_LENGTH = 120000
const MAX_SYSTEM_LENGTH = 120000
const USER_VISIBLE_AI_ERROR_CODES = new Set([
  'account_deactivated',
  'billing_hard_limit_reached',
  'insufficient_quota',
  'invalid_api_key',
  'rate_limit_exceeded',
])

const messageSchema = z.object({
  role: z.enum(['system', 'user', 'assistant', 'tool']),
  content: z.string().max(MAX_CONTENT_LENGTH),
  phase: z.enum(['commentary', 'final_answer']).optional(),
  toolName: z.string().optional(),
  toolCallId: z.string().optional(),
})

const agentRequestSchema = z.object({
  system: z.string().max(MAX_SYSTEM_LENGTH),
  messages: z.array(messageSchema).min(1).max(MAX_MESSAGES),
  mode: z.enum(['reader', 'writer', 'composer']).default('writer'),
  aiConfig: z
    .object({
      apiKey: z.string().optional(),
      baseUrl: z.string().optional(),
      model: z.string().optional(),
    })
    .optional(),
})

const agentSessionSchema = z.object({
  sessionId: z.string().min(1),
  clientInstanceId: z.string().min(1),
})

const contextBudgetSchema = z
  .object({
    inputTokens: z.number().optional(),
    outputTokens: z.number().optional(),
    totalTokens: z.number().optional(),
    contextWindowTokens: z.number().optional(),
    remainingTokens: z.number().optional(),
    usedRatio: z.number().optional(),
    model: z.string().optional(),
    updatedAt: z.string(),
  })
  .optional()

const openAgentSessionSchema = agentSessionSchema.extend({
  system: z.string().max(MAX_SYSTEM_LENGTH).optional(),
  mode: z.enum(['reader', 'writer', 'composer']).default('writer'),
  messages: z.array(messageSchema).max(MAX_MESSAGES).optional(),
  contextBudget: contextBudgetSchema,
})

const runtimeAgentRequestSchema = agentSessionSchema.extend({
  stateVersion: z.number().int().positive().optional(),
  messages: z.array(messageSchema).min(1).max(MAX_MESSAGES),
  mode: z.enum(['reader', 'writer', 'composer']).default('writer'),
  aiConfig: z
    .object({
      apiKey: z.string().optional(),
      baseUrl: z.string().optional(),
      model: z.string().optional(),
    })
    .optional(),
})

function isAiConfigurationError(error) {
  return (
    error instanceof Error &&
    ['AI features are not enabled', 'AI API key is not configured'].includes(
      error.message
    )
  )
}

function getUserVisibleAiErrorMessage(error) {
  if (error instanceof Error && USER_VISIBLE_AI_ERROR_CODES.has(error.code)) {
    return error.message
  }

  return 'Failed to run agent turn.'
}

function getRuntimeErrorStatus(error) {
  if (!(error instanceof Error)) {
    return 500
  }

  if (
    [
      'SESSION_NOT_OPEN',
      'SESSION_CLIENT_INACTIVE',
      'SESSION_OWNED_BY_ANOTHER_TAB',
      'RUN_IN_PROGRESS',
      'STALE_SESSION_STATE',
    ].includes(error.code)
  ) {
    return 409
  }

  return 500
}

async function openAgentSession(req, res) {
  const parsed = openAgentSessionSchema.safeParse(req.body ?? {})
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid agent session request.' })
  }

  const state = AgentRuntimeCache.openSession({
    projectId: req.params.project_id,
    user: req.user,
    ...parsed.data,
  })
  res.json(state)
}

async function heartbeatAgentSession(req, res) {
  const parsed = agentSessionSchema.safeParse(req.body ?? {})
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid agent session request.' })
  }

  const state = AgentRuntimeCache.heartbeatSession({
    projectId: req.params.project_id,
    user: req.user,
    ...parsed.data,
  })
  if (!state) {
    return res.status(404).json({ error: 'Agent session cache is not open.' })
  }
  res.json(state)
}

async function closeAgentSession(req, res) {
  const parsed = agentSessionSchema.safeParse(req.body ?? {})
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid agent session request.' })
  }

  const state = AgentRuntimeCache.closeSession({
    projectId: req.params.project_id,
    user: req.user,
    ...parsed.data,
  })
  res.json(state)
}

async function runAgentTurn(req, res) {
  const parsed = agentRequestSchema.safeParse(req.body ?? {})
  if (!parsed.success) {
    logger.warn(
      {
        issues: parsed.error.issues,
        systemLength:
          typeof req.body?.system === 'string' ? req.body.system.length : null,
        messageCount: Array.isArray(req.body?.messages)
          ? req.body.messages.length
          : null,
        messageLengths: Array.isArray(req.body?.messages)
          ? req.body.messages.map((message) =>
              typeof message?.content === 'string'
                ? message.content.length
                : null
            )
          : null,
      },
      'Invalid agent request'
    )
    return res.status(400).json({ error: 'Invalid agent request.' })
  }

  try {
    const response = await AgentService.runTurn(parsed.data)
    res.json(response)
  } catch (error) {
    if (isAiConfigurationError(error)) {
      logger.warn({ err: error }, 'Agent AI configuration is invalid')
      return res.status(400).json({ error: error.message })
    }

    logger.error({ err: error }, 'Failed to run agent AI turn')
    res.status(500).json({ error: getUserVisibleAiErrorMessage(error) })
  }
}

function writeStreamEvent(res, event) {
  if (res.writableEnded || res.destroyed) {
    return
  }
  res.write(`data: ${JSON.stringify(event)}\n\n`)
}

async function runAgentTurnStream(req, res) {
  const parsed = agentRequestSchema.safeParse(req.body ?? {})
  const runtimeParsed = runtimeAgentRequestSchema.safeParse(req.body ?? {})
  if (!parsed.success) {
    if (runtimeParsed.success) {
      return runAgentRuntimeTurnStream(req, res, runtimeParsed.data)
    }

    logger.warn(
      {
        issues: parsed.error.issues,
        systemLength:
          typeof req.body?.system === 'string' ? req.body.system.length : null,
        messageCount: Array.isArray(req.body?.messages)
          ? req.body.messages.length
          : null,
      },
      'Invalid streaming agent request'
    )
    return res.status(400).json({ error: 'Invalid agent request.' })
  }

  const abortController = new AbortController()
  req.on('close', () => {
    abortController.abort()
  })

  res.status(200)
  res.setHeader('Content-Type', 'text/event-stream')
  res.setHeader('Cache-Control', 'no-cache, no-transform')
  res.setHeader('Connection', 'keep-alive')
  res.flushHeaders?.()

  try {
    writeStreamEvent(res, { type: 'start' })
    const response = await AgentService.runTurnStream({
      ...parsed.data,
      abortSignal: abortController.signal,
      emit: (event) => writeStreamEvent(res, event),
    })
    writeStreamEvent(res, { type: 'done', ...response })
  } catch (error) {
    if (abortController.signal.aborted) {
      writeStreamEvent(res, { type: 'cancelled' })
    } else if (isAiConfigurationError(error)) {
      logger.warn({ err: error }, 'Agent AI streaming configuration is invalid')
      writeStreamEvent(res, { type: 'error', message: error.message })
    } else {
      logger.error({ err: error }, 'Failed to stream agent AI turn')
      writeStreamEvent(res, {
        type: 'error',
        message: getUserVisibleAiErrorMessage(error),
      })
    }
  } finally {
    if (!res.writableEnded && !res.destroyed) {
      res.end()
    }
  }
}

async function runAgentRuntimeTurnStream(req, res, data) {
  let runtimeState
  try {
    runtimeState = AgentRuntimeCache.getSessionForRun({
      projectId: req.params.project_id,
      user: req.user,
      sessionId: data.sessionId,
      clientInstanceId: data.clientInstanceId,
    })
    if (data.stateVersion && data.stateVersion < runtimeState.stateVersion) {
      const error = new Error('Agent session state is stale.')
      error.code = 'STALE_SESSION_STATE'
      throw error
    }
  } catch (error) {
    logger.warn(
      {
        err: error,
        projectId: req.params.project_id,
        sessionId: data.sessionId,
        clientInstanceId: data.clientInstanceId,
        stateVersion: data.stateVersion,
      },
      'Agent runtime stream session rejected'
    )
    return res.status(getRuntimeErrorStatus(error)).json({
      error: error instanceof Error ? error.message : 'Agent session failed.',
      code: error instanceof Error ? error.code : undefined,
    })
  }

  const abortController = new AbortController()
  const runId = `${Date.now()}-${Math.random().toString(36).slice(2)}`
  AgentRuntimeCache.startRun(runtimeState, runId)
  logger.info(
    {
      projectId: req.params.project_id,
      sessionId: data.sessionId,
      clientInstanceId: data.clientInstanceId,
      runId,
      stateVersion: runtimeState.stateVersion,
      recentMessageCount: runtimeState.recentMessages.length,
      incomingMessageCount: data.messages.length,
      mode: data.mode,
    },
    'Agent runtime stream started'
  )
  req.on('close', () => {
    logger.info(
      {
        projectId: req.params.project_id,
        sessionId: data.sessionId,
        runId,
      },
      'Agent runtime stream request closed'
    )
    abortController.abort()
  })

  res.status(200)
  res.setHeader('Content-Type', 'text/event-stream')
  res.setHeader('Cache-Control', 'no-cache, no-transform')
  res.setHeader('Connection', 'keep-alive')
  res.flushHeaders?.()

  const inputMessages = [...runtimeState.recentMessages, ...data.messages]

  try {
    writeStreamEvent(res, { type: 'start', runId })
    const response = await AgentService.runTurnStream({
      system: runtimeState.system,
      messages: inputMessages,
      aiConfig: data.aiConfig,
      mode: data.mode,
      abortSignal: abortController.signal,
      emit: (event) => writeStreamEvent(res, event),
    })
    logger.info(
      {
        projectId: req.params.project_id,
        sessionId: data.sessionId,
        runId,
        messageLength: response.message?.length ?? 0,
        toolCallCount: response.toolCalls?.length ?? 0,
        applyPatchCallCount: response.applyPatchCalls?.length ?? 0,
        final: response.final,
      },
      'Agent runtime stream AI turn completed'
    )
    const assistantMessages = response.message
      ? [
          {
            role: 'assistant',
            content: response.message,
            phase: response.phase,
          },
        ]
      : []
    const responseOutputItems = response.outputItems?.length
      ? response.outputItems
      : assistantMessages
    const { outputItems: _outputItems, ...publicResponse } = response
    AgentRuntimeCache.finishRun(runtimeState, {
      messages: [...data.messages, ...responseOutputItems],
      usage: response.contextBudget,
      mode: data.mode,
    })
    writeStreamEvent(res, {
      type: 'done',
      ...publicResponse,
      stateVersion: runtimeState.stateVersion,
    })
    logger.info(
      {
        projectId: req.params.project_id,
        sessionId: data.sessionId,
        runId,
        stateVersion: runtimeState.stateVersion,
      },
      'Agent runtime stream done event written'
    )
  } catch (error) {
    AgentRuntimeCache.failRun(runtimeState)
    if (abortController.signal.aborted) {
      writeStreamEvent(res, { type: 'cancelled' })
    } else if (isAiConfigurationError(error)) {
      logger.warn({ err: error }, 'Agent AI streaming configuration is invalid')
      writeStreamEvent(res, { type: 'error', message: error.message })
    } else {
      logger.error({ err: error }, 'Failed to stream runtime agent AI turn')
      writeStreamEvent(res, {
        type: 'error',
        message: getUserVisibleAiErrorMessage(error),
      })
    }
  } finally {
    if (!res.writableEnded && !res.destroyed) {
      res.end()
    }
  }
}

export default {
  closeAgentSession: expressify(closeAgentSession),
  heartbeatAgentSession: expressify(heartbeatAgentSession),
  openAgentSession: expressify(openAgentSession),
  runAgentTurn: expressify(runAgentTurn),
  runAgentTurnStream: expressify(runAgentTurnStream),
}
