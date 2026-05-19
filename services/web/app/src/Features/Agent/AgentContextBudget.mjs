const MODEL_CONTEXT_WINDOWS = [
  [/^gpt-5/i, 400000],
  [/^gpt-4\.1/i, 1000000],
  [/^gpt-4o/i, 128000],
  [/^o3/i, 200000],
  [/^o4-mini/i, 200000],
]

export function getContextWindowTokens(model) {
  if (!model) {
    return undefined
  }

  const entry = MODEL_CONTEXT_WINDOWS.find(([pattern]) => pattern.test(model))
  return entry?.[1]
}

function readUsageNumber(usage, keys) {
  for (const key of keys) {
    if (typeof usage?.[key] === 'number') {
      return usage[key]
    }
  }
  return undefined
}

export function buildContextBudget({ model, usage }) {
  if (!usage) {
    return undefined
  }

  const inputTokens = readUsageNumber(usage, ['input_tokens', 'inputTokens'])
  const outputTokens = readUsageNumber(usage, ['output_tokens', 'outputTokens'])
  const totalTokens =
    readUsageNumber(usage, ['total_tokens', 'totalTokens']) ??
    (typeof inputTokens === 'number' && typeof outputTokens === 'number'
      ? inputTokens + outputTokens
      : undefined)
  const contextWindowTokens = getContextWindowTokens(model)
  const remainingTokens =
    typeof contextWindowTokens === 'number' && typeof inputTokens === 'number'
      ? Math.max(contextWindowTokens - inputTokens, 0)
      : undefined
  const usedRatio =
    typeof contextWindowTokens === 'number' && typeof inputTokens === 'number'
      ? Math.min(inputTokens / contextWindowTokens, 1)
      : undefined

  return {
    inputTokens,
    outputTokens,
    totalTokens,
    contextWindowTokens,
    remainingTokens,
    usedRatio,
    model,
    updatedAt: new Date().toISOString(),
  }
}

export default {
  buildContextBudget,
  getContextWindowTokens,
}
