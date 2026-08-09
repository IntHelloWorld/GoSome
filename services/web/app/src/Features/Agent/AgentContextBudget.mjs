const MODEL_CONTEXT_WINDOWS_BY_ID = new Map([
  ['claude_primary', 200_000],
  ['gemini_primary', 1_048_576],
])

export function getContextWindowTokens(modelId) {
  return MODEL_CONTEXT_WINDOWS_BY_ID.get(modelId)
}

export function buildContextBudget({ modelId, usage }) {
  if (!usage) {
    return undefined
  }

  const inputTokens = usage.inputTokens
  const outputTokens = usage.outputTokens
  const totalTokens = usage.totalTokens
  const contextWindowTokens = getContextWindowTokens(modelId)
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
    model: modelId,
    updatedAt: new Date().toISOString(),
  }
}

export default {
  buildContextBudget,
  getContextWindowTokens,
}
