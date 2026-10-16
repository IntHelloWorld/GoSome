const MODEL_ID_PATTERN = /^[a-z][a-z0-9_]*$/
const SUPPORTED_PROVIDERS = new Set(['openai', 'anthropic', 'google'])

const models = [
  {
    id: 'openai_primary',
    provider: 'openai',
    modelName: 'gpt-5.6-terra',
    supportsReasoningSummary: true,
  },
  {
    id: 'claude_primary',
    provider: 'anthropic',
    modelName: 'claude-opus-4-6-thinking',
    supportsReasoningSummary: true,
  },
  {
    id: 'gemini_primary',
    provider: 'google',
    modelName: 'gemini-3.1-pro-preview',
    supportsReasoningSummary: true,
  },
]

function validateModels(entries) {
  const ids = new Set()

  for (const model of entries) {
    const keys = Object.keys(model).sort()
    if (keys.join(',') !== 'id,modelName,provider,supportsReasoningSummary') {
      throw new Error(
        `AI model entries must contain id, provider, modelName and supportsReasoningSummary: ${JSON.stringify(keys)}`
      )
    }
    if (!MODEL_ID_PATTERN.test(model.id)) {
      throw new Error(`Invalid AI model ID: ${model.id}`)
    }
    if (ids.has(model.id)) {
      throw new Error(`Duplicate AI model ID: ${model.id}`)
    }
    if (!SUPPORTED_PROVIDERS.has(model.provider)) {
      throw new Error(
        `Unsupported AI model provider for ${model.id}: ${model.provider}`
      )
    }
    if (typeof model.modelName !== 'string' || !model.modelName.trim()) {
      throw new Error(`Invalid AI model name for ${model.id}`)
    }
    if (typeof model.supportsReasoningSummary !== 'boolean') {
      throw new Error(`Invalid reasoning summary capability for ${model.id}`)
    }

    ids.add(model.id)
    Object.freeze(model)
  }

  return Object.freeze(entries)
}

const validatedModels = validateModels(models)
const modelsById = new Map(validatedModels.map(model => [model.id, model]))

export function getModelConfig(id) {
  const model = modelsById.get(id)
  if (!model) {
    throw new Error(`AI model is not supported: ${id}`)
  }
  return model
}

export function getModelIds() {
  return [...modelsById.keys()]
}

export function getModels() {
  return validatedModels
}

export function hasModelId(id) {
  return modelsById.has(id)
}

export default {
  getModelConfig,
  getModelIds,
  getModels,
  hasModelId,
}
