import OpenAI from 'openai'
import Settings from '@overleaf/settings'
import logger from '@overleaf/logger'

export function isAiEnabled(customConfig) {
  return Boolean(customConfig?.apiKey || Settings.ai?.enabled)
}

export function getAiApiKey(customConfig) {
  return customConfig?.apiKey || Settings.ai?.apiKey
}

export function getAiModelName(customConfig) {
  return customConfig?.model || Settings.ai?.model || 'gpt-4o-mini'
}

export function createAiClient(customConfig) {
  if (!isAiEnabled(customConfig)) {
    return null
  }

  return new OpenAI({
    apiKey: getAiApiKey(customConfig),
    baseURL: customConfig?.baseUrl || Settings.ai?.baseUrl || undefined,
  })
}

export function assertAiConfigured(customConfig) {
  if (!isAiEnabled(customConfig)) {
    throw new Error('AI features are not enabled')
  }

  if (!getAiApiKey(customConfig)) {
    throw new Error('AI API key is not configured')
  }
}

export async function generateAiText({
  prompt,
  messages,
  instructions,
  tools,
  toolChoice,
  aiConfig,
  abortSignal,
}) {
  assertAiConfigured(aiConfig)
  const client = createAiClient(aiConfig)
  const request = {
    model: getAiModelName(aiConfig),
    input: messages ?? prompt,
    instructions,
    tools,
    tool_choice: toolChoice,
  }

  logger.info(
    {
      model: request.model,
      stream: false,
      request,
    },
    'AI responses.create request started'
  )

  try {
    const response = await client.responses.create(request, {
      signal: abortSignal,
    })
    logger.info(
      {
        model: request.model,
        stream: false,
        responseId: response?.id,
        status: response?.status,
        outputItemCount: Array.isArray(response?.output)
          ? response.output.length
          : undefined,
      },
      'AI responses.create request completed'
    )
    return response
  } catch (error) {
    logger.error(
      {
        err: error,
        model: request.model,
        stream: false,
      },
      'AI responses.create request failed'
    )
    throw error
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
  const client = createAiClient(aiConfig)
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

export default {
  assertAiConfigured,
  createAiClient,
  generateAiText,
  getAiModelName,
  streamAiText,
}
