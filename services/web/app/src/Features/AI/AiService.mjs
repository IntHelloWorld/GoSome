import OpenAI from 'openai'
import Settings from '@overleaf/settings'
import logger from '@overleaf/logger'

const AI_REQUEST_MODEL_NAMES = {
  'gpt-5.4': 'gpt-5.4',
  'gpt-5.5': 'gpt-5.5',
}
export const DEFAULT_AI_MODEL = 'gpt-5.4'
export const ALLOWED_AI_MODELS = Object.keys(AI_REQUEST_MODEL_NAMES)
const RESPONSES_STREAM_CONNECT_TIMEOUT_MS = 20_000

export function getAiApiKey() {
  return Settings.ai?.apiKey
}

export function getAiModelName(customConfig) {
  return customConfig?.model || DEFAULT_AI_MODEL
}

export function getAiRequestModelName(customConfig) {
  const model = getAiModelName(customConfig)
  return AI_REQUEST_MODEL_NAMES[model]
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

function summarizeInputContent(content) {
  if (typeof content === 'string') {
    return {
      kind: 'text',
      textLength: content.length,
      partCount: 1,
      imageCount: 0,
    }
  }

  if (!Array.isArray(content)) {
    return {
      kind: typeof content,
      textLength: 0,
      partCount: 0,
      imageCount: 0,
    }
  }

  return content.reduce(
    (summary, part) => {
      summary.partCount += 1
      if (part?.type === 'input_text') {
        summary.textLength += part.text?.length ?? 0
      } else if (part?.type === 'input_image') {
        summary.imageCount += 1
        if (typeof part.image_url === 'string') {
          const imageLength = part.image_url.length
          summary.maxImageUrlLength = Math.max(
            summary.maxImageUrlLength,
            imageLength
          )
          if (part.image_url.startsWith('data:')) {
            summary.dataUrlImageCount += 1
          }
        }
      }
      return summary
    },
    {
      kind: 'parts',
      textLength: 0,
      partCount: 0,
      imageCount: 0,
      dataUrlImageCount: 0,
      maxImageUrlLength: 0,
    }
  )
}

function summarizeAiInput(input) {
  if (typeof input === 'string') {
    return {
      kind: 'prompt',
      messageCount: 1,
      textLength: input.length,
      partCount: 1,
      imageCount: 0,
      dataUrlImageCount: 0,
      maxImageUrlLength: 0,
    }
  }

  if (!Array.isArray(input)) {
    return {
      kind: typeof input,
      messageCount: 0,
      textLength: 0,
      partCount: 0,
      imageCount: 0,
      dataUrlImageCount: 0,
      maxImageUrlLength: 0,
    }
  }

  return input.reduce(
    (summary, message) => {
      const contentSummary = summarizeInputContent(message?.content)
      summary.messageCount += 1
      summary.textLength += contentSummary.textLength
      summary.partCount += contentSummary.partCount
      summary.imageCount += contentSummary.imageCount
      summary.dataUrlImageCount += contentSummary.dataUrlImageCount ?? 0
      summary.maxImageUrlLength = Math.max(
        summary.maxImageUrlLength,
        contentSummary.maxImageUrlLength ?? 0
      )
      return summary
    },
    {
      kind: 'messages',
      messageCount: 0,
      textLength: 0,
      partCount: 0,
      imageCount: 0,
      dataUrlImageCount: 0,
      maxImageUrlLength: 0,
    }
  )
}

function summarizeAiRequestForLog(request) {
  return {
    model: request.model,
    stream: request.stream,
    instructionsLength: request.instructions?.length ?? 0,
    input: summarizeAiInput(request.input),
    toolCount: request.tools?.length ?? 0,
    toolNames: request.tools
      ?.map(tool => tool.name || tool.type)
      .filter(Boolean),
    toolChoice: request.tool_choice,
  }
}

function createResponsesConnectSignal(parentSignal) {
  const controller = new AbortController()
  let timeoutError
  const timeout = setTimeout(() => {
    timeoutError = new Error(
      `AI responses.create stream request timed out after ${RESPONSES_STREAM_CONNECT_TIMEOUT_MS}ms`
    )
    timeoutError.code = 'AI_STREAM_CONNECT_TIMEOUT'
    controller.abort(timeoutError)
  }, RESPONSES_STREAM_CONNECT_TIMEOUT_MS)

  const abortFromParent = () => {
    controller.abort(parentSignal.reason)
  }

  if (parentSignal) {
    if (parentSignal.aborted) {
      abortFromParent()
    } else {
      parentSignal.addEventListener('abort', abortFromParent, { once: true })
    }
  }

  return {
    signal: controller.signal,
    getTimeoutError: () => timeoutError,
    clearConnectTimeout: () => {
      clearTimeout(timeout)
    },
    dispose: () => {
      clearTimeout(timeout)
      parentSignal?.removeEventListener('abort', abortFromParent)
    },
  }
}

async function* disposeAfterStream(stream, dispose) {
  try {
    for await (const event of stream) {
      yield event
    }
  } finally {
    dispose()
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
    model: getAiRequestModelName(aiConfig),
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
      request: summarizeAiRequestForLog(request),
    },
    'AI responses.create stream request started'
  )

  const connectSignal = createResponsesConnectSignal(abortSignal)
  try {
    const stream = await client.responses.create(request, {
      signal: connectSignal.signal,
    })
    connectSignal.clearConnectTimeout()
    logger.info(
      {
        model: request.model,
        stream: true,
        request: summarizeAiRequestForLog(request),
      },
      'AI responses.create stream request returned'
    )
    return disposeAfterStream(stream, connectSignal.dispose)
  } catch (error) {
    const timeoutError = connectSignal.getTimeoutError()
    const loggedError = timeoutError ?? error
    logger.error(
      {
        err: loggedError,
        model: request.model,
        stream: true,
        request: summarizeAiRequestForLog(request),
      },
      'AI responses.create stream request failed'
    )
    connectSignal.dispose()
    throw loggedError
  }
}

export async function testAiModel({ aiConfig, abortSignal }) {
  assertAiConfigured(aiConfig)
  const client = createAiClient()
  const model = getAiRequestModelName(aiConfig)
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
  getAiRequestModelName,
  streamAiText,
  testAiModel,
}
