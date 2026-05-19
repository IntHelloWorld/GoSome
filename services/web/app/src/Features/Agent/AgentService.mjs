import logger from '@overleaf/logger'
import AiService from '../AI/AiService.mjs'
import { jsonResponseInstruction } from './AgentPrompts.mjs'
import { buildContextBudget } from './AgentContextBudget.mjs'

const paperAgentTools = [
  {
    type: 'function',
    name: 'readSource',
    description:
      'Read exact LaTeX source by short Composer block IDs like file1/para1/sec1.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        blockIds: {
          type: 'array',
          items: { type: 'string' },
        },
        numbered: { type: 'boolean' },
      },
      required: ['blockIds'],
    },
  },
  {
    type: 'function',
    name: 'searchSource',
    description:
      'Search LaTeX source across Composer blocks using a regular expression. Results are returned as concise text lines with path, block ID, line number, and line text.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        query: { type: 'string', minLength: 1 },
        maxResults: {
          type: 'integer',
          minimum: 1,
        },
      },
      required: ['query'],
    },
  },
  {
    type: 'function',
    name: 'editSummary',
    description:
      'Edit the Composer summary for a short paragraph block ID like para1. The browser applies, audits, and can roll back this change.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        blockId: { type: 'string', minLength: 1 },
        summary: { type: 'string' },
      },
      required: ['blockId', 'summary'],
    },
  },
  { type: 'apply_patch' },
]

const agentModeTools = {
  reader: new Set(['readSource', 'searchSource']),
  composer: new Set(['readSource', 'searchSource', 'editSummary']),
  writer: new Set(['readSource', 'searchSource', 'editSummary', 'apply_patch']),
}

function normalizeAgentMode(mode) {
  return mode === 'reader' || mode === 'composer' || mode === 'writer'
    ? mode
    : 'writer'
}

function buildPaperAgentTools(mode) {
  const allowedTools = agentModeTools[normalizeAgentMode(mode)]
  return paperAgentTools.filter((tool) =>
    tool.type === 'apply_patch'
      ? allowedTools.has('apply_patch')
      : allowedTools.has(tool.name)
  )
}

function normalizeToolOutputStatus(status) {
  return status === 'failed' || status === 'rejected' ? 'failed' : 'completed'
}

function normalizeToolOutputText(value) {
  if (typeof value === 'string') {
    return value
  }

  return JSON.stringify(value)
}

function normalizeToolMessage(message) {
  if (message.toolName === 'apply_patch') {
    const parsed = parseJsonText(message.content)
    return {
      type: 'apply_patch_call_output',
      call_id: message.toolCallId,
      status: normalizeToolOutputStatus(parsed.status),
      output: normalizeToolOutputText(
        parsed.output ?? parsed.operation ?? parsed
      ),
    }
  }

  return {
    type: 'function_call_output',
    call_id: message.toolCallId,
    output: message.content,
  }
}

function normalizeMessages(messages) {
  return messages.map((message) => {
    if (message.type) {
      return message
    }

    if (message.role === 'tool') {
      return normalizeToolMessage(message)
    }

    if (message.role === 'assistant') {
      return {
        type: 'message',
        role: 'assistant',
        phase: message.phase ?? 'final_answer',
        content: [
          {
            type: 'output_text',
            text: message.content,
          },
        ],
      }
    }

    return {
      role: message.role,
      content: message.content,
    }
  })
}

function parseJsonText(value) {
  if (typeof value !== 'string' || !value.trim()) {
    return {}
  }

  return JSON.parse(value)
}

function getResponseOutputItems(response) {
  return Array.isArray(response?.output) ? response.output : []
}

function getResponseText(response) {
  if (typeof response?.output_text === 'string' && response.output_text) {
    return response.output_text
  }

  return getResponseOutputItems(response)
    .flatMap((item) => (Array.isArray(item.content) ? item.content : []))
    .filter(
      (part) => part.type === 'output_text' && typeof part.text === 'string'
    )
    .map((part) => part.text)
    .join('')
}

function getResponseTextByPhase(response) {
  return getResponseOutputItems(response)
    .filter((item) => item.type === 'message')
    .reduce(
      (textByPhase, item) => {
        const phase =
          item.phase === 'commentary' ? 'commentary' : 'final_answer'
        const text = Array.isArray(item.content)
          ? item.content
              .filter(
                (part) =>
                  part.type === 'output_text' && typeof part.text === 'string'
              )
              .map((part) => part.text)
              .join('')
          : ''

        textByPhase[phase] += text
        return textByPhase
      },
      {
        commentary: '',
        final_answer: '',
      }
    )
}

function normalizeResponseToolCalls(response) {
  return getResponseOutputItems(response)
    .filter((item) => item.type === 'function_call')
    .map((item, index) => ({
      id: item.call_id || item.id || `call_${index}`,
      name: item.name,
      input: parseJsonText(item.arguments),
    }))
    .filter((call) => typeof call.name === 'string')
}

function normalizeResponseApplyPatchCalls(response) {
  return getResponseOutputItems(response)
    .filter((item) => item.type === 'apply_patch_call')
    .map((item, index) => ({
      id: item.call_id || item.id || `call_${index}`,
      type: 'apply_patch_call',
      status: item.status || 'completed',
      call_id: item.call_id || item.id || `call_${index}`,
      operation: item.operation,
    }))
    .filter((call) => call.operation?.type === 'update_file')
}

function normalizeResponseStreamToolCall(event) {
  if (event.type !== 'response.output_item.done') {
    return null
  }

  const item = event.item
  if (item?.type !== 'function_call') {
    return null
  }

  return {
    id: item.call_id || item.id,
    name: item.name,
    input: parseJsonText(item.arguments),
  }
}

function normalizeResponseStreamApplyPatchCall(event) {
  if (event.type !== 'response.output_item.done') {
    return null
  }

  const item = event.item
  if (
    item?.type !== 'apply_patch_call' ||
    item.operation?.type !== 'update_file'
  ) {
    return null
  }

  return {
    id: item.call_id || item.id,
    type: 'apply_patch_call',
    status: item.status || 'completed',
    call_id: item.call_id || item.id,
    operation: item.operation,
  }
}

function logFullLlmPrompt({
  aiConfig,
  finalSystem,
  finalMessages,
  tools,
  stream,
}) {
  logger.info(
    {
      model: AiService.getAiModelName(aiConfig),
      stream,
      instructions: finalSystem,
      messages: finalMessages,
      tools,
      systemLength: finalSystem.length,
      messageCount: finalMessages.length,
      messageLengths: finalMessages.map((message) =>
        typeof message.content === 'string'
          ? message.content.length
          : JSON.stringify(message.content ?? '').length
      ),
    },
    'Agent AI full LLM prompt'
  )
}

export async function runTurn({ system, messages, aiConfig, mode }) {
  const finalSystem = `${system}\n\n${jsonResponseInstruction}`
  const finalMessages = normalizeMessages(messages)
  const tools = buildPaperAgentTools(mode)

  logFullLlmPrompt({
    aiConfig,
    finalSystem,
    finalMessages,
    tools,
    stream: false,
  })

  const result = await AiService.generateAiText({
    aiConfig,
    instructions: finalSystem,
    messages: finalMessages,
    tools,
  })
  const textByPhase = getResponseTextByPhase(result)
  const text =
    textByPhase.final_answer ||
    textByPhase.commentary ||
    getResponseText(result)
  const toolCalls = normalizeResponseToolCalls(result)
  const applyPatchCalls = normalizeResponseApplyPatchCalls(result)
  const hasToolCalls = toolCalls.length > 0 || applyPatchCalls.length > 0
  const final = toolCalls.length === 0 && applyPatchCalls.length === 0
  const phase = hasToolCalls || !final ? 'commentary' : 'final_answer'
  const model = AiService.getAiModelName(aiConfig)
  const contextBudget = buildContextBudget({ model, usage: result.usage })

  return {
    message: text.trim(),
    phase,
    toolCalls,
    applyPatchCalls,
    final,
    rawText: text,
    contextBudget,
    outputItems: getResponseOutputItems(result),
  }
}

export async function runTurnStream({
  system,
  messages,
  aiConfig,
  mode,
  abortSignal,
  emit,
}) {
  const finalSystem = `${system}\n\n${jsonResponseInstruction}`
  const finalMessages = normalizeMessages(messages)
  const tools = buildPaperAgentTools(mode)

  logFullLlmPrompt({
    aiConfig,
    finalSystem,
    finalMessages,
    tools,
    stream: true,
  })

  const result = await AiService.streamAiText({
    aiConfig,
    instructions: finalSystem,
    messages: finalMessages,
    tools,
    abortSignal,
  })
  const toolCalls = []
  const applyPatchCalls = []
  const seenToolCallIds = new Set()
  const seenApplyPatchCallIds = new Set()
  const phaseByOutputIndex = new Map()
  let text = ''
  let currentPhase = 'commentary'
  let sawExplicitPhase = false
  const textByPhase = {
    commentary: '',
    final_answer: '',
  }
  let usage
  let outputItems = []

  for await (const part of result) {
    if (part.type === 'response.completed') {
      outputItems = getResponseOutputItems(part.response)
      if (part.response?.usage) {
        usage = part.response.usage
      }
      logger.info(
        {
          outputItemCount: outputItems.length,
          inputTokens: usage?.input_tokens,
          outputTokens: usage?.output_tokens,
          totalTokens: usage?.total_tokens,
        },
        'Agent AI stream response completed'
      )
      continue
    }

    if (part.type === 'response.output_item.added') {
      if (part.item?.type === 'message') {
        const phase =
          part.item.phase === 'commentary' ? 'commentary' : 'final_answer'
        sawExplicitPhase = true
        currentPhase = phase
        phaseByOutputIndex.set(part.output_index, phase)
      }
      continue
    }

    if (part.type === 'response.output_text.delta') {
      const phase = phaseByOutputIndex.get(part.output_index) ?? currentPhase
      text += part.delta
      textByPhase[phase] += part.delta
      emit({ type: 'text_delta', delta: part.delta, phase })
      continue
    }

    const responseApplyPatchCall = normalizeResponseStreamApplyPatchCall(part)
    if (
      responseApplyPatchCall &&
      !seenApplyPatchCallIds.has(responseApplyPatchCall.id)
    ) {
      seenApplyPatchCallIds.add(responseApplyPatchCall.id)
      applyPatchCalls.push(responseApplyPatchCall)
      logger.info(
        {
          id: responseApplyPatchCall.id,
          path: responseApplyPatchCall.operation.path,
          diffLength: responseApplyPatchCall.operation.diff?.length ?? 0,
        },
        'Agent AI stream apply_patch call'
      )
      emit({
        type: 'apply_patch_call',
        id: responseApplyPatchCall.id,
        operation: responseApplyPatchCall.operation,
      })
      continue
    }

    const responseToolCall = normalizeResponseStreamToolCall(part)
    if (responseToolCall && !seenToolCallIds.has(responseToolCall.id)) {
      seenToolCallIds.add(responseToolCall.id)
      toolCalls.push(responseToolCall)
      logger.info(
        {
          id: responseToolCall.id,
          name: responseToolCall.name,
          input: responseToolCall.input,
        },
        'Agent AI stream tool call'
      )
      emit({
        type: 'tool_call',
        id: responseToolCall.id,
        name: responseToolCall.name,
        input: responseToolCall.input,
      })
      continue
    }
  }

  const hasToolCalls = toolCalls.length > 0 || applyPatchCalls.length > 0
  const responseText =
    !sawExplicitPhase && !hasToolCalls
      ? text
      : textByPhase.final_answer || textByPhase.commentary || text
  const final = toolCalls.length === 0 && applyPatchCalls.length === 0
  const phase = hasToolCalls || !final ? 'commentary' : 'final_answer'
  const model = AiService.getAiModelName(aiConfig)
  const contextBudget = buildContextBudget({ model, usage })

  logger.info(
    {
      messageLength: responseText.length,
      toolCallCount: toolCalls.length,
      applyPatchCallCount: applyPatchCalls.length,
      final,
      phase,
    },
    'Agent AI stream normalized response'
  )

  return {
    message: responseText.trim(),
    phase,
    toolCalls,
    applyPatchCalls,
    final,
    rawText: responseText,
    contextBudget,
    outputItems,
  }
}

export default {
  runTurn,
  runTurnStream,
}
