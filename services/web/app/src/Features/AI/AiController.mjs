import { z } from 'zod'
import logger from '@overleaf/logger'
import { expressify } from '@overleaf/promise-utils'
import AiService from './AiService.mjs'

const TEST_MODEL_TIMEOUT_MS = 5000

const testModelSchema = z.object({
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

function getProviderErrorMessage(error) {
  if (error instanceof Error && error.message) {
    return error.message
  }

  return 'AI model test failed.'
}

async function testModel(req, res) {
  const parsed = testModelSchema.safeParse(req.body ?? {})
  if (!parsed.success) {
    logger.warn({ issues: parsed.error.issues }, 'Invalid AI model test request')
    return res.status(400).json({ error: 'Invalid AI model test request.' })
  }

  const abortController = new AbortController()
  const timeout = setTimeout(() => abortController.abort(), TEST_MODEL_TIMEOUT_MS)
  res.on('close', () => {
    if (!res.writableEnded) {
      abortController.abort()
    }
  })

  try {
    const startedAt = Date.now()
    const result = await AiService.testAiModel({
      aiConfig: parsed.data.aiConfig,
      abortSignal: abortController.signal,
    })

    res.json({
      ok: true,
      model: result.model,
      elapsedMs: Date.now() - startedAt,
    })
  } catch (error) {
    if (res.destroyed) {
      return
    }

    if (abortController.signal.aborted) {
      return res.status(408).json({ error: 'AI model test timed out.' })
    }

    if (isAiConfigurationError(error)) {
      logger.warn({ err: error }, 'AI model test configuration is invalid')
      return res.status(400).json({ error: error.message })
    }

    logger.warn({ err: error }, 'AI model test failed')
    res.status(502).json({ error: getProviderErrorMessage(error) })
  } finally {
    clearTimeout(timeout)
  }
}

export default {
  testModel: expressify(testModel),
}
