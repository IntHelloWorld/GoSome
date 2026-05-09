import { generateText, streamText } from 'ai'
import { createOpenAI } from '@ai-sdk/openai'
import Settings from '@overleaf/settings'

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

  return createOpenAI({
    apiKey: getAiApiKey(customConfig),
    baseURL: customConfig?.baseUrl || Settings.ai?.baseUrl,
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
  system,
  tools,
  toolChoice,
  aiConfig,
  abortSignal,
}) {
  assertAiConfigured(aiConfig)
  const openai = createAiClient(aiConfig)
  const model = openai(getAiModelName(aiConfig))

  return await generateText({
    model,
    prompt,
    messages,
    system,
    tools,
    toolChoice,
    abortSignal,
  })
}

export async function streamAiText({
  prompt,
  messages,
  system,
  aiConfig,
  abortSignal,
}) {
  assertAiConfigured(aiConfig)
  const openai = createAiClient(aiConfig)
  const model = openai(getAiModelName(aiConfig))

  return await streamText({
    model,
    prompt,
    messages,
    system,
    abortSignal,
  })
}

export default {
  assertAiConfigured,
  createAiClient,
  generateAiText,
  getAiModelName,
  streamAiText,
}
