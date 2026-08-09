import { createAnthropic } from '@ai-sdk/anthropic'
import { createGoogleGenerativeAI } from '@ai-sdk/google'
import { createOpenAI } from '@ai-sdk/openai'
import logger from '@overleaf/logger'
import Settings from '@overleaf/settings'
import { streamText } from 'ai'

import {
  getModelConfig,
  getModelIds,
  getModels,
  hasModelId,
} from './AiModelRegistry.mjs'

const STREAM_FIRST_CHUNK_TIMEOUT_MS = 20_000

export const AI_MODEL_IDS = getModelIds()

function getDefaultModelId() {
  return Settings.ai?.defaultModelId
}

function getProviderConfig(provider) {
  return Settings.ai?.providers?.[provider]
}

function validateProviderConfig(provider) {
  const config = getProviderConfig(provider)
  if (typeof config?.apiKey !== 'string' || !config.apiKey.trim()) {
    throw new Error(`AI ${provider} API key is not configured`)
  }
  if (config.baseUrl) {
    let url
    try {
      url = new URL(config.baseUrl)
    } catch {
      throw new Error(`AI ${provider} base URL is invalid`)
    }
    if (!['http:', 'https:'].includes(url.protocol)) {
      throw new Error(`AI ${provider} base URL is invalid`)
    }
  }
  return config
}

function validateAiSettings() {
  if (JSON.stringify(Settings.ai?.models) !== JSON.stringify(getModels())) {
    throw new Error('AI model settings do not match the model registry')
  }
  const defaultModelId = getDefaultModelId()
  if (!defaultModelId) {
    throw new Error('AI_DEFAULT_MODEL_ID is not configured')
  }
  if (!hasModelId(defaultModelId)) {
    throw new Error(`AI default model is not supported: ${defaultModelId}`)
  }

  const configuredProviders = new Set(
    AI_MODEL_IDS.map(modelId => getModelConfig(modelId).provider)
  )
  for (const provider of configuredProviders) {
    validateProviderConfig(provider)
  }
}

validateAiSettings()

const openaiConfig = validateProviderConfig('openai')
const anthropicConfig = validateProviderConfig('anthropic')
const googleConfig = validateProviderConfig('google')
const providers = {
  openai: createOpenAI({
    apiKey: openaiConfig.apiKey,
    baseURL: openaiConfig.baseUrl || undefined,
  }),
  anthropic: createAnthropic({
    apiKey: anthropicConfig.apiKey,
    baseURL: anthropicConfig.baseUrl || undefined,
  }),
  google: createGoogleGenerativeAI({
    apiKey: googleConfig.apiKey,
    baseURL: googleConfig.baseUrl || undefined,
  }),
}

export function getAiModelId(aiConfig) {
  return aiConfig?.modelId || getDefaultModelId()
}

export function assertAiConfigured(aiConfig) {
  const modelId = getAiModelId(aiConfig)
  const modelConfig = getModelConfig(modelId)
  validateProviderConfig(modelConfig.provider)
  return modelConfig
}

export function getLanguageModel(modelId) {
  const { provider, modelName } = getModelConfig(modelId)
  if (provider === 'openai') {
    return providers.openai.responses(modelName)
  }
  return providers[provider](modelName)
}

function getReasoningSummaryProviderOptions(modelConfig) {
  if (!modelConfig.supportsReasoningSummary) {
    return undefined
  }

  if (modelConfig.provider === 'openai') {
    return {
      openai: {
        reasoningSummary: 'auto',
      },
    }
  }

  if (modelConfig.provider === 'anthropic') {
    return {
      anthropic: {
        thinking: {
          type: 'adaptive',
          display: 'summarized',
        },
      },
    }
  }

  if (modelConfig.provider === 'google') {
    return {
      google: {
        thinkingConfig: {
          includeThoughts: true,
        },
      },
    }
  }

  throw new Error(
    `AI reasoning summary provider is not supported: ${modelConfig.provider}`
  )
}

function summarizeContent(content) {
  if (typeof content === 'string') {
    return { kind: 'text', textLength: content.length, partCount: 1 }
  }
  if (!Array.isArray(content)) {
    return { kind: typeof content, textLength: 0, partCount: 0 }
  }

  return content.reduce(
    (summary, part) => {
      summary.partCount += 1
      if (part?.type === 'text') {
        summary.textLength += part.text?.length ?? 0
      } else if (part?.type === 'image' || part?.type === 'file') {
        summary.visualCount += 1
      } else if (part?.type === 'tool-call') {
        summary.toolCallCount += 1
      } else if (part?.type === 'tool-result') {
        summary.toolResultCount += 1
      }
      return summary
    },
    {
      kind: 'parts',
      textLength: 0,
      partCount: 0,
      visualCount: 0,
      toolCallCount: 0,
      toolResultCount: 0,
    }
  )
}

function summarizeRequest({ modelId, provider, messages, system, tools }) {
  return {
    modelId,
    provider,
    systemLength: system?.length ?? 0,
    messageCount: messages?.length ?? 0,
    messages: messages?.map(message => ({
      role: message.role,
      content: summarizeContent(message.content),
    })),
    toolCount: tools ? Object.keys(tools).length : 0,
    toolNames: tools ? Object.keys(tools) : [],
  }
}

export function streamAiText({
  prompt,
  messages,
  instructions,
  tools,
  toolChoice,
  aiConfig,
  abortSignal,
  maxOutputTokens,
}) {
  const modelId = getAiModelId(aiConfig)
  const modelConfig = assertAiConfigured(aiConfig)
  const { provider } = modelConfig
  const requestSummary = summarizeRequest({
    modelId,
    provider,
    messages,
    system: instructions,
    tools,
  })

  logger.info({ request: requestSummary }, 'AI SDK streamText request started')

  return streamText({
    model: getLanguageModel(modelId),
    prompt,
    messages,
    system: instructions,
    tools,
    toolChoice,
    maxOutputTokens,
    providerOptions: getReasoningSummaryProviderOptions(modelConfig),
    abortSignal,
    timeout: { firstChunkMs: STREAM_FIRST_CHUNK_TIMEOUT_MS },
    onEnd({ finishReason, usage }) {
      logger.info(
        {
          modelId,
          provider,
          finishReason,
          inputTokens: usage.inputTokens,
          outputTokens: usage.outputTokens,
          totalTokens: usage.totalTokens,
        },
        'AI SDK streamText request completed'
      )
    },
    onError({ error }) {
      logger.error(
        { err: error, modelId, provider, request: requestSummary },
        'AI SDK streamText request failed'
      )
    },
  })
}

export async function testAiModel({ aiConfig, abortSignal }) {
  const modelId = getAiModelId(aiConfig)
  const { provider } = assertAiConfigured(aiConfig)
  const result = streamAiText({
    prompt: 'Reply with OK.',
    aiConfig,
    abortSignal,
    maxOutputTokens: 64,
  })
  let text = ''

  for await (const part of result.fullStream) {
    if (part.type === 'text-delta') {
      text += part.text
    }
    if (part.type === 'error') {
      throw part.error
    }
  }

  if (!text.trim()) {
    throw new Error('AI model test stream ended without text output.')
  }

  return { modelId, provider }
}

export default {
  AI_MODEL_IDS,
  assertAiConfigured,
  getAiModelId,
  getLanguageModel,
  streamAiText,
  testAiModel,
}
