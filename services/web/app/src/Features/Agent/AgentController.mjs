import { z } from 'zod'
import logger from '@overleaf/logger'
import { expressify } from '@overleaf/promise-utils'
import AgentService from './AgentService.mjs'
import AgentRuntimeCache from './AgentRuntimeCache.mjs'
import { AI_MODEL_IDS } from '../AI/AiService.mjs'

const MAX_MESSAGES = 200
const MAX_CONTENT_LENGTH = 120000
const MAX_SYSTEM_LENGTH = 120000
const MAX_VISUAL_DATA_URL_LENGTH = 4 * 1024 * 1024
const MAX_VISUAL_ATTACHMENTS = 5
const aiConfigSchema = z
  .object({
    modelId: z.enum(AI_MODEL_IDS).optional(),
  })
  .strict()
  .optional()
const agentModeSchema = z.enum(['reader', 'writer', 'composer', 'compile'])
const inputTextContentPartSchema = z
  .object({
    type: z.literal('input_text'),
    text: z.string().max(MAX_CONTENT_LENGTH),
  })
  .strict()

const inputImageContentPartSchema = z
  .object({
    type: z.literal('input_image'),
    image_url: z
      .string()
      .max(MAX_VISUAL_DATA_URL_LENGTH)
      .regex(/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/),
    detail: z.literal('high').optional(),
  })
  .strict()

const messageContentPartsSchema = z
  .array(
    z.discriminatedUnion('type', [
      inputTextContentPartSchema,
      inputImageContentPartSchema,
    ])
  )
  .min(1)
  .superRefine((parts, ctx) => {
    const imageCount = parts.filter(part => part.type === 'input_image').length
    if (imageCount > MAX_VISUAL_ATTACHMENTS) {
      ctx.addIssue({
        code: z.ZodIssueCode.too_big,
        maximum: MAX_VISUAL_ATTACHMENTS,
        type: 'array',
        inclusive: true,
        message: `Attach no more than ${MAX_VISUAL_ATTACHMENTS} visual files.`,
      })
    }
  })

const messageContentSchema = z.union([
  z.string().max(MAX_CONTENT_LENGTH),
  messageContentPartsSchema,
])
const toolInputSchema = z
  .record(z.string(), z.unknown())
  .refine(value => JSON.stringify(value).length <= MAX_CONTENT_LENGTH)

function countMessageImageInputs(message) {
  if (!Array.isArray(message?.content)) {
    return 0
  }
  return message.content.filter(part => part?.type === 'input_image').length
}

const chatMessageSchema = z
  .object({
    role: z.enum(['system', 'user', 'assistant']),
    content: messageContentSchema,
    phase: z.enum(['commentary', 'final_answer']).optional(),
  })
  .strict()

const toolCallMessageSchema = z
  .object({
    role: z.literal('assistant'),
    content: z
      .array(
        z
          .object({
            type: z.literal('tool-call'),
            toolCallId: z.string().min(1),
            toolName: z.string().min(1),
            input: toolInputSchema,
          })
          .strict()
      )
      .min(1),
  })
  .strict()

const toolResultMessageSchema = z
  .object({
    role: z.literal('tool'),
    content: z
      .array(
        z
          .object({
            type: z.literal('tool-result'),
            toolCallId: z.string().min(1),
            toolName: z.string().min(1),
            output: z
              .object({
                type: z.literal('text'),
                value: z.string().max(MAX_CONTENT_LENGTH),
              })
              .strict(),
          })
          .strict()
      )
      .min(1),
  })
  .strict()

const messageSchema = z.union([
  chatMessageSchema,
  toolCallMessageSchema,
  toolResultMessageSchema,
])

const agentRequestSchema = z
  .object({
    system: z.string().max(MAX_SYSTEM_LENGTH),
    messages: z.array(messageSchema).min(1).max(MAX_MESSAGES),
    mode: agentModeSchema.default('writer'),
    aiConfig: aiConfigSchema,
  })
  .superRefine((request, ctx) => {
    const imageCount = request.messages.reduce(
      (count, message) => count + countMessageImageInputs(message),
      0
    )
    if (imageCount > MAX_VISUAL_ATTACHMENTS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['messages'],
        message: `Attach no more than ${MAX_VISUAL_ATTACHMENTS} visual files.`,
      })
    }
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
  mode: agentModeSchema.default('writer'),
  messages: z.array(messageSchema).max(MAX_MESSAGES).optional(),
  contextBudget: contextBudgetSchema,
  reset: z.boolean().optional(),
})

const runtimeAgentRequestSchema = agentSessionSchema.extend({
  stateVersion: z.number().int().positive().optional(),
  messages: z.array(messageSchema).min(1).max(MAX_MESSAGES),
  mode: agentModeSchema.default('writer'),
  aiConfig: aiConfigSchema,
  stripImageInputsAfterRun: z.boolean().optional(),
})

function isAiConfigurationError(error) {
  return (
    error instanceof Error &&
    /^AI .+ (?:is not configured|is not supported|is invalid)/.test(
      error.message
    )
  )
}

function getUserVisibleAiErrorMessage(error) {
  if (isAiConfigurationError(error)) {
    return error.message
  }
  return 'AI provider request failed.'
}

function getErrorStatusCode(error) {
  if (typeof error?.status === 'number') {
    return error.status
  }
  if (typeof error?.statusCode === 'number') {
    return error.statusCode
  }
  if (typeof error?.response?.status === 'number') {
    return error.response.status
  }
  return undefined
}

function getAiStreamErrorEvent(error) {
  if (isAiConfigurationError(error)) {
    return {
      type: 'error',
      message: error.message,
      code: 'AI_CONFIGURATION_ERROR',
      recoverability: 'fatal',
    }
  }

  const status = getErrorStatusCode(error)
  if (status === 429 || status >= 500) {
    return {
      type: 'error',
      message:
        status === 429
          ? 'AI provider rate limit exceeded.'
          : 'AI provider is temporarily unavailable.',
      code: status === 429 ? 'AI_RATE_LIMITED' : 'AI_UPSTREAM_UNAVAILABLE',
      recoverability: 'retryable',
    }
  }

  const internalMessage = error instanceof Error ? error.message : ''
  if (
    /network|timeout|timed out|fetch|socket|connection|econnreset|etimedout/i.test(
      internalMessage
    )
  ) {
    return {
      type: 'error',
      message: 'AI provider connection failed.',
      code: 'AI_TEMPORARY_IO_FAILURE',
      recoverability: 'retryable',
    }
  }

  return {
    type: 'error',
    message: getUserVisibleAiErrorMessage(error),
    code: 'AI_TURN_FAILED',
    recoverability: 'fatal',
  }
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
    messages: parsed.data.messages
      ? AgentService.normalizeAgentMessages(parsed.data.messages)
      : undefined,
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
  res.on('close', () => {
    if (!res.writableEnded) {
      abortController.abort()
    }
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
      emit: event => writeStreamEvent(res, event),
    })
    const { modelMessages: _modelMessages, ...publicResponse } = response
    writeStreamEvent(res, { type: 'done', ...publicResponse })
  } catch (error) {
    if (abortController.signal.aborted) {
      writeStreamEvent(res, { type: 'cancelled' })
    } else if (isAiConfigurationError(error)) {
      logger.warn({ err: error }, 'Agent AI streaming configuration is invalid')
      writeStreamEvent(res, getAiStreamErrorEvent(error))
    } else {
      logger.error({ err: error }, 'Failed to stream agent AI turn')
      writeStreamEvent(res, getAiStreamErrorEvent(error))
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
  res.on('close', () => {
    if (res.writableEnded) {
      return
    }
    logger.info(
      {
        projectId: req.params.project_id,
        sessionId: data.sessionId,
        runId,
      },
      'Agent runtime stream request closed'
    )
    abortController.abort()
    AgentRuntimeCache.failRun(runtimeState, runId)
  })

  res.status(200)
  res.setHeader('Content-Type', 'text/event-stream')
  res.setHeader('Cache-Control', 'no-cache, no-transform')
  res.setHeader('Connection', 'keep-alive')
  res.flushHeaders?.()

  const inputMessages = AgentRuntimeCache.pruneUnansweredToolCalls(
    AgentService.normalizeAgentMessages([
      ...runtimeState.recentMessages,
      ...data.messages,
    ])
  )

  try {
    writeStreamEvent(res, { type: 'start', runId })
    const response = await AgentService.runTurnStream({
      system: runtimeState.system,
      messages: inputMessages,
      aiConfig: data.aiConfig,
      mode: data.mode,
      abortSignal: abortController.signal,
      emit: event => writeStreamEvent(res, event),
    })
    if (abortController.signal.aborted) {
      AgentRuntimeCache.failRun(runtimeState, runId)
      writeStreamEvent(res, { type: 'cancelled' })
      return
    }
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
    const { modelMessages, ...publicResponse } = response
    const finished = AgentRuntimeCache.finishRun(
      runtimeState,
      {
        messages: [...inputMessages, ...modelMessages],
        replaceMessages: true,
        contextBudget: response.contextBudget,
        mode: data.mode,
        stripImageInputs: response.final || data.stripImageInputsAfterRun,
      },
      runId
    )
    if (!finished) {
      writeStreamEvent(res, { type: 'cancelled' })
      return
    }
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
    AgentRuntimeCache.failRun(runtimeState, runId)
    if (abortController.signal.aborted) {
      writeStreamEvent(res, { type: 'cancelled' })
    } else if (isAiConfigurationError(error)) {
      logger.warn({ err: error }, 'Agent AI streaming configuration is invalid')
      writeStreamEvent(res, getAiStreamErrorEvent(error))
    } else {
      logger.error({ err: error }, 'Failed to stream runtime agent AI turn')
      writeStreamEvent(res, getAiStreamErrorEvent(error))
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
  runAgentTurnStream: expressify(runAgentTurnStream),
}
