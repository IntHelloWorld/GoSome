import { z } from 'zod'
import logger from '@overleaf/logger'
import { expressify } from '@overleaf/promise-utils'
import AgentService from './AgentService.mjs'

const MAX_MESSAGES = 24
const MAX_CONTENT_LENGTH = 120000
const MAX_SYSTEM_LENGTH = 120000

const messageSchema = z.object({
  role: z.enum(['system', 'user', 'assistant', 'tool']),
  content: z.string().max(MAX_CONTENT_LENGTH),
  toolName: z.string().optional(),
  toolCallId: z.string().optional(),
})

const agentRequestSchema = z.object({
  system: z.string().max(MAX_SYSTEM_LENGTH),
  messages: z.array(messageSchema).min(1).max(MAX_MESSAGES),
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
          ? req.body.messages.map(message =>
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
    res.status(500).json({ error: 'Failed to run agent turn.' })
  }
}

export default {
  runAgentTurn: expressify(runAgentTurn),
}
