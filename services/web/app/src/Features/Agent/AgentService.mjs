import { tool } from 'ai'
import { z } from 'zod'
import logger from '@overleaf/logger'
import AiService from '../AI/AiService.mjs'
import { jsonResponseInstruction } from './AgentPrompts.mjs'

function buildPaperAgentTools(aiConfig) {
  AiService.assertAiConfigured(aiConfig)
  const openai = AiService.createAiClient(aiConfig)

  return {
    readSource: tool({
      description:
        'Read exact LaTeX source by short Composer block IDs like para1/sec1, or by document path/id and optional source range.',
      inputSchema: z.object({
        blockIds: z.array(z.string()).optional(),
        blockId: z.string().optional(),
        ids: z.array(z.string()).optional(),
        path: z.string().optional(),
        docId: z.string().optional(),
        from: z.number().int().nonnegative().optional(),
        to: z.number().int().nonnegative().optional(),
        numbered: z.boolean().optional(),
      }),
    }),
    searchSource: tool({
      description:
        'Search LaTeX source across project documents. Results are line-bounded and capped by maxResults/maxChars.',
      inputSchema: z.object({
        query: z.string().min(1),
        maxResults: z.number().int().positive().max(20).optional(),
        maxChars: z.number().int().positive().max(10000).optional(),
      }),
    }),
    editSummary: tool({
      description:
        'Edit the Composer summary for a short paragraph block ID like para1. The browser applies, audits, and can roll back this change.',
      inputSchema: z.object({
        blockId: z.string().min(1),
        summary: z.string(),
      }),
    }),
    compile: tool({
      description:
        'Reserved compile interface. Use only when the user asks to compile or verify compile state.',
      inputSchema: z.object({}),
    }),
    apply_patch: openai.tools.applyPatch({
      execute: async ({ callId, operation }) => ({
        callId,
        operation,
      }),
    }),
  }
}

function normalizeMessages(messages) {
  return messages.map(message => {
    if (message.role === 'tool') {
      return {
        role: 'user',
        content: `Tool result (${message.toolName ?? 'tool'}${message.toolCallId ? ` ${message.toolCallId}` : ''}):\n${message.content}`,
      }
    }

    return {
      role: message.role,
      content: message.content,
    }
  })
}

function parseAgentJson(text) {
  const trimmed = text.trim()
  try {
    return JSON.parse(trimmed)
  } catch (error) {
    const match = trimmed.match(/\{[\s\S]*\}/)
    if (!match) {
      throw error
    }
    return JSON.parse(match[0])
  }
}

function normalizeToolCalls(toolCalls) {
  if (!Array.isArray(toolCalls)) {
    return []
  }

  return toolCalls
    .map((call, index) => ({
      id: call.toolCallId || call.id || `call_${index}`,
      name: call.toolName || call.name,
      input: call.input || call.args || {},
    }))
    .filter(call => typeof call.name === 'string')
}

function normalizeApplyPatchCalls(toolCalls, toolResults) {
  const seenCallIds = new Set()
  const calls = normalizeToolCalls(toolCalls)
    .filter(call => call.name === 'apply_patch')
    .map(call => ({
      id: call.id,
      type: 'apply_patch_call',
      status: 'completed',
      call_id: call.id,
      operation: call.input.operation ?? call.input,
    }))

  const results = Array.isArray(toolResults)
    ? toolResults
        .filter(result => (result.toolName || result.name) === 'apply_patch')
        .map((result, index) => {
          const output = result.output || result.result || {}
          const id =
            result.toolCallId || result.id || output.callId || `call_${index}`
          return {
            id,
            type: 'apply_patch_call',
            status: 'completed',
            call_id: id,
            operation: output.operation || result.operation,
          }
        })
    : []

  return [...calls, ...results]
    .filter(call => call.operation?.type === 'update_file')
    .filter(call => {
      const callId = call.call_id || call.id
      if (seenCallIds.has(callId)) {
        return false
      }
      seenCallIds.add(callId)
      return true
    })
}

export async function runTurn({ system, messages, aiConfig }) {
  const finalSystem = `${system}\n\n${jsonResponseInstruction}`
  const finalMessages = normalizeMessages(messages)

  logger.info(
    {
      model: AiService.getAiModelName(aiConfig),
      system: finalSystem,
      messages: finalMessages,
    },
    'Agent AI request messages'
  )

  const result = await AiService.generateAiText({
    aiConfig,
    system: finalSystem,
    messages: finalMessages,
    tools: buildPaperAgentTools(aiConfig),
  })
  const toolCalls = normalizeToolCalls(result.toolCalls).filter(
    call => call.name !== 'apply_patch'
  )
  const applyPatchCalls = normalizeApplyPatchCalls(
    result.toolCalls,
    result.toolResults
  )
  const response = result.text?.trim()
    ? parseAgentJson(result.text)
    : {
        message: '',
        applyPatchCalls: [],
        final: toolCalls.length === 0,
      }

  return {
    message: typeof response.message === 'string' ? response.message : '',
    toolCalls,
    applyPatchCalls,
    final: Boolean(response.final),
    rawText: result.text,
  }
}

export default {
  runTurn,
}
