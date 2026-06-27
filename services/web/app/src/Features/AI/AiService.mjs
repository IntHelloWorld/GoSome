import OpenAI from 'openai'
import Settings from '@overleaf/settings'
import logger from '@overleaf/logger'

export const DEFAULT_AI_MODEL = 'gpt-5.4'
export const ALLOWED_AI_MODELS = ['gpt-5.4', 'gpt-5.5']

export function getAiApiKey() {
  return Settings.ai?.apiKey
}

export function getAiModelName(customConfig) {
  return customConfig?.model || DEFAULT_AI_MODEL
}

export function createAiClient() {
  return new OpenAI({
    apiKey: getAiApiKey(),
    baseURL: Settings.ai?.baseUrl || undefined,
  })
}

export function assertAiConfigured(customConfig) {
  if (!getAiApiKey()) {
    throw new Error('AI API key is not configured')
  }

  const model = getAiModelName(customConfig)
  if (!ALLOWED_AI_MODELS.includes(model)) {
    throw new Error(`AI model is not supported: ${model}`)
  }
}

export async function streamAiText({
  prompt,
  messages,
  instructions,
  tools,
  toolChoice,
  aiConfig,
  abortSignal,
}) {
  assertAiConfigured(aiConfig)
  const client = createAiClient()
  const request = {
    model: getAiModelName(aiConfig),
    input: messages ?? prompt,
    instructions,
    stream: true,
    tools,
    tool_choice: toolChoice,
  }

  logger.info(
    {
      model: request.model,
      stream: true,
      request,
    },
    'AI responses.create stream request started'
  )

  try {
    const stream = await client.responses.create(request, {
      signal: abortSignal,
    })
    logger.info(
      {
        model: request.model,
        stream: true,
      },
      'AI responses.create stream request returned'
    )
    return stream
  } catch (error) {
    logger.error(
      {
        err: error,
        model: request.model,
        stream: true,
      },
      'AI responses.create stream request failed'
    )
    throw error
  }
}

export async function testAiModel({ aiConfig, abortSignal }) {
  assertAiConfigured(aiConfig)
  const client = createAiClient()
  const model = getAiModelName(aiConfig)
  const request = {
    model,
    input: 'Hi',
    stream: true,
    max_output_tokens: 1,
  }

  logger.info(
    {
      model,
      stream: true,
      request,
    },
    'AI model test request started'
  )

  try {
    const stream = await client.responses.create(request, {
      signal: abortSignal,
    })
    let responseId

    for await (const event of stream) {
      if (event.type === 'response.completed') {
        responseId = event.response?.id
        break
      }
    }

    if (!responseId) {
      throw new Error('AI model test stream ended before completion.')
    }

    logger.info(
      {
        model,
        stream: true,
        responseId,
      },
      'AI model test request completed'
    )

    return { model }
  } catch (error) {
    logger.error(
      {
        err: error,
        model,
        stream: true,
      },
      'AI model test request failed'
    )
    throw error
  }
}

export default {
  ALLOWED_AI_MODELS,
  assertAiConfigured,
  createAiClient,
  getAiModelName,
  streamAiText,
  testAiModel,
}
