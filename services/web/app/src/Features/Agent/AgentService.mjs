import logger from '@overleaf/logger'
import AiService from '../AI/AiService.mjs'
import { buildContextBudget } from './AgentContextBudget.mjs'

const COMPILE_LATEX_BASE_DESCRIPTION =
  'Compile the current LaTeX project and return a concise structured summary. Entries include at most 5 errors and 5 warnings; raw logs and info entries are omitted. Compile mode only. When compilation succeeds with a PDF, the tool returns pdfPageCount.'

const paperAgentTools = [
  {
    type: 'function',
    name: 'loadSkill',
    description:
      'Load full instructions for an available built-in Agent skill by exact name before using that skill.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        name: { type: 'string', minLength: 1 },
      },
      required: ['name'],
    },
  },
  {
    type: 'function',
    name: 'readSource',
    description:
      'Read exact LaTeX source covered by Composer block IDs from the project skeleton. Section and file block reads include the full block contents. Source-backed block IDs match marker IDs like para1/sec1/file1; top-level file block IDs are file:<docId>.',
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
    modes: ['reader', 'composer'],
  },
  {
    type: 'function',
    name: 'readSource',
    description:
      'Read the full exact LaTeX source for a project .tex file path. Writer and Compile modes only.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        path: { type: 'string', minLength: 1 },
        numbered: { type: 'boolean' },
      },
      required: ['path'],
    },
    modes: ['writer', 'compile'],
  },
  {
    type: 'function',
    name: 'searchSource',
    description:
      'Search LaTeX source with JavaScript RegExp syntax; no inline flags like (?s).',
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
      'Edit the Composer summary for a surviving paragraph block ID from the project skeleton, usually a marker ID like para1. Do not call this for a paragraph block that was just deleted by apply_patch or deleteBlock; deleting the paragraph also removes its summary.',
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
  {
    type: 'function',
    name: 'createDoc',
    description:
      'Create a new project LaTeX document file and write its initial content. Writer, Composer, and Compile modes only. Use a root-level .tex filename when the user does not explicitly name a folder. If the path includes folders, the browser creates any missing folders before creating the document. The tool output includes docId, path, and createdFolders; use docId and path for follow-up edits.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        path: { type: 'string', minLength: 1 },
        content: { type: 'string' },
      },
      required: ['path', 'content'],
    },
  },
  {
    type: 'function',
    name: 'deleteDoc',
    description:
      'Delete an existing project LaTeX document file by project .tex path. Writer mode only. This deletes the project file, not just its contents.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        path: { type: 'string', minLength: 1 },
      },
      required: ['path'],
    },
  },
  {
    type: 'function',
    name: 'compileLatex',
    description: COMPILE_LATEX_BASE_DESCRIPTION,
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        stopOnFirstError: { type: 'boolean' },
      },
    },
    modes: ['compile'],
  },
  {
    type: 'function',
    name: 'renderPdfImages',
    description:
      'Render selected pages from the latest successful compiled PDF into temporary PNG handles. Requires compileLatex to have produced pdfGenerated=true first. Compile mode only. Accepts up to 5 1-based page numbers.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        pages: {
          type: 'array',
          minItems: 1,
          maxItems: 5,
          items: { type: 'integer', minimum: 1 },
        },
      },
      required: ['pages'],
    },
    modes: ['compile'],
  },
  {
    type: 'function',
    name: 'analyzeImages',
    description:
      'Attach temporary PNG handles from rendered PDF pages to the next model turn as image inputs for visual analysis. Handles must come from renderPdfImages. Compile mode only. Accepts up to 5 paths.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        paths: {
          type: 'array',
          minItems: 1,
          maxItems: 5,
          items: { type: 'string', minLength: 1 },
        },
      },
      required: ['paths'],
    },
    modes: ['compile'],
  },
  {
    type: 'function',
    name: 'analyzeProjectImages',
    description:
      'Attach project image files to the next model turn for visual analysis. Use project-relative image paths from the project skeleton. Paths may omit a supported extension. Supports PNG, JPEG, WebP, SVG, and the first page of PDF files. Reader, Writer, and Composer modes only. Accepts up to 5 paths.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        paths: {
          type: 'array',
          minItems: 1,
          maxItems: 5,
          items: { type: 'string', minLength: 1 },
        },
      },
      required: ['paths'],
    },
    modes: ['reader', 'writer', 'composer'],
  },
  {
    type: 'function',
    name: 'locatePdfPagesForSourceBlock',
    description:
      'Locate PDF page numbers for a Composer/source block using SyncTeX. Input is a blockId only. The block may span multiple PDF pages, so the tool returns all matching 1-based page numbers. Requires the latest successful compileLatex result to have pdfGenerated=true. Compile mode only.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        blockId: { type: 'string', minLength: 1 },
      },
      required: ['blockId'],
    },
    modes: ['compile'],
  },
  {
    type: 'function',
    name: 'insertBlock',
    description:
      'Insert a Composer structure block near an existing block. Composer mode only. Supports paragraph, section, subsection, subsubsection, and include. For paragraph blocks, content becomes the Composer summary and the inserted LaTeX source block starts empty. For include blocks, content is an existing project .tex path, not the target host document. The tool output includes insertedBlockId; use it for follow-up edits to the new block.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        targetBlockId: { type: 'string', minLength: 1 },
        position: { type: 'string', enum: ['before', 'after'] },
        blockType: {
          type: 'string',
          enum: [
            'paragraph',
            'section',
            'subsection',
            'subsubsection',
            'include',
          ],
        },
        content: { type: 'string', minLength: 1 },
      },
      required: ['targetBlockId', 'position', 'blockType', 'content'],
    },
  },
  {
    type: 'function',
    name: 'deleteBlock',
    description:
      'Delete a Composer block by block ID. Composer mode only. By default, delete the smallest safe scope: section/subsection/subsubsection targets remove only the section header and keep the body, include file blocks delete only the include command, and leaf blocks delete only that block. Set mode=block when you should delete the whole block subtree or a top-level project file. Set deleteIncludedFile=true when you should delete the included project file too.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        blockId: { type: 'string', minLength: 1 },
        mode: { type: 'string', enum: ['block'] },
        deleteIncludedFile: { type: 'boolean' },
      },
      required: ['blockId'],
    },
  },
  {
    type: 'function',
    name: 'apply_patch',
    description:
      'Edit an existing project LaTeX document with an OpenAI apply_patch V4A diff. Writer and Compile modes only. In Writer mode, use this for manuscript prose and LaTeX structure edits; the runtime formats changed source and normalizes Composer markers after applying the patch. Provide the project .tex path and a headerless diff with @@ hunks, context lines, - removals, and + additions.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        path: { type: 'string', minLength: 1 },
        diff: { type: 'string', minLength: 1 },
      },
      required: ['path', 'diff'],
    },
  },
]

const agentModeTools = {
  reader: new Set([
    'loadSkill',
    'readSource',
    'searchSource',
    'analyzeProjectImages',
  ]),
  composer: new Set([
    'loadSkill',
    'readSource',
    'searchSource',
    'editSummary',
    'createDoc',
    'insertBlock',
    'deleteBlock',
    'analyzeProjectImages',
  ]),
  writer: new Set([
    'loadSkill',
    'readSource',
    'searchSource',
    'editSummary',
    'createDoc',
    'deleteDoc',
    'apply_patch',
    'analyzeProjectImages',
  ]),
  compile: new Set([
    'loadSkill',
    'readSource',
    'searchSource',
    'createDoc',
    'compileLatex',
    'renderPdfImages',
    'analyzeImages',
    'locatePdfPagesForSourceBlock',
    'apply_patch',
  ]),
}

function normalizeAgentMode(mode) {
  return mode === 'reader' ||
    mode === 'composer' ||
    mode === 'writer' ||
    mode === 'compile'
    ? mode
    : 'writer'
}

function buildPaperAgentTools(mode) {
  const normalizedMode = normalizeAgentMode(mode)
  const allowedTools = agentModeTools[normalizedMode]
  return paperAgentTools
    .filter((tool) => {
      if (tool.modes && !tool.modes.includes(normalizedMode)) {
        return false
      }
      return allowedTools.has(tool.name)
    })
    .map((tool) => {
      const { modes, ...modelTool } = tool
      return modelTool
    })
}

function normalizeToolOutputText(value) {
  if (typeof value === 'string') {
    return value
  }

  return JSON.stringify(value)
}

function normalizeToolMessage(message) {
  return {
    type: 'function_call_output',
    call_id: message.toolCallId,
    output: message.content,
  }
}

function normalizeMessages(messages) {
  return messages.map((message) => {
    if (message?.type === 'apply_patch_call') {
      return {
        type: 'function_call',
        id: message.id,
        call_id: message.call_id || message.id,
        name: 'apply_patch',
        arguments: JSON.stringify({
          path: message.operation?.path,
          diff: message.operation?.diff,
        }),
      }
    }

    if (message?.type === 'apply_patch_call_output') {
      return {
        type: 'function_call_output',
        call_id: message.call_id || message.id,
        output: normalizeToolOutputText(message.output ?? message),
      }
    }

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

function summarizePromptContentForLog(content) {
  if (typeof content === 'string') {
    return {
      kind: 'text',
      textLength: content.length,
      partCount: 1,
      imageCount: 0,
      dataUrlImageCount: 0,
      maxImageUrlLength: 0,
    }
  }

  if (!Array.isArray(content)) {
    return {
      kind: typeof content,
      textLength: 0,
      partCount: 0,
      imageCount: 0,
      dataUrlImageCount: 0,
      maxImageUrlLength: 0,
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
          summary.maxImageUrlLength = Math.max(
            summary.maxImageUrlLength,
            part.image_url.length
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

function summarizePromptMessageForLog(message) {
  if (!message || typeof message !== 'object' || !('content' in message)) {
    return message
  }

  return {
    role: message.role,
    type: message.type,
    phase: message.phase,
    content: summarizePromptContentForLog(message.content),
  }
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

function getResponseOutputItemKey(item) {
  if (!item || typeof item !== 'object') {
    return null
  }

  return item.call_id || item.id || null
}

function mergeStreamedOutputItems(outputItems, streamedOutputItems) {
  if (streamedOutputItems.length === 0) {
    return outputItems
  }

  const seenKeys = new Set(outputItems.map(getResponseOutputItemKey))
  const missingItems = streamedOutputItems.filter((item) => {
    const key = getResponseOutputItemKey(item)
    return key && !seenKeys.has(key)
  })

  return missingItems.length ? [...outputItems, ...missingItems] : outputItems
}

function normalizeResponseStreamToolCall(event) {
  if (event.type !== 'response.output_item.done') {
    return null
  }

  const item = event.item
  if (item?.type !== 'function_call') {
    return null
  }

  if (item.name === 'apply_patch') {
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
  if (item?.type === 'apply_patch_call') {
    if (item.operation?.type !== 'update_file') {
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

  if (item?.type !== 'function_call' || item.name !== 'apply_patch') {
    return null
  }

  const input = parseJsonText(item.arguments)
  return {
    id: item.call_id || item.id,
    type: 'apply_patch_call',
    status: item.status || 'completed',
    call_id: item.call_id || item.id,
    operation: {
      type: 'update_file',
      path: typeof input.path === 'string' ? input.path : '',
      diff: typeof input.diff === 'string' ? input.diff : '',
    },
  }
}

function logLlmPromptSummary({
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
      systemLength: finalSystem.length,
      messageCount: finalMessages.length,
      messages: finalMessages.map(summarizePromptMessageForLog),
      toolCount: tools.length,
      toolNames: tools.map(tool => tool.name || tool.type).filter(Boolean),
    },
    'Agent AI LLM prompt summary'
  )
}

export async function runTurnStream({
  system,
  messages,
  aiConfig,
  mode,
  abortSignal,
  emit,
}) {
  const finalSystem = system
  const finalMessages = normalizeMessages(messages)
  const tools = buildPaperAgentTools(mode)

  logLlmPromptSummary({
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
  const streamedOutputItems = []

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
      streamedOutputItems.push(part.item)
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
      streamedOutputItems.push(part.item)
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
  outputItems = mergeStreamedOutputItems(outputItems, streamedOutputItems)

  logger.info(
    {
      messageLength: responseText.length,
      toolCallCount: toolCalls.length,
      applyPatchCallCount: applyPatchCalls.length,
      outputItemCount: outputItems.length,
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
  runTurnStream,
}
