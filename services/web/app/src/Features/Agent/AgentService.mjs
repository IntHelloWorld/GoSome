import logger from '@overleaf/logger'
import { jsonSchema, tool } from 'ai'
import AiService from '../AI/AiService.mjs'
import { buildContextBudget } from './AgentContextBudget.mjs'
import { normalizeAgentMessages } from './AgentModelMessages.mjs'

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
      'Edit an existing project LaTeX document with a V4A diff. Writer and Compile modes only. In Writer mode, use this for manuscript prose and LaTeX structure edits; the runtime formats changed source and normalizes Composer markers after applying the patch. Provide the project .tex path and a headerless diff with @@ hunks, context lines, - removals, and + additions.',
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
  const entries = paperAgentTools
    .filter(tool => {
      if (tool.modes && !tool.modes.includes(normalizedMode)) {
        return false
      }
      return allowedTools.has(tool.name)
    })
    .map(toolDefinition => {
      const { name, description, parameters } = toolDefinition
      return [
        name,
        tool({
          description,
          inputSchema: jsonSchema(parameters),
        }),
      ]
    })
  return Object.fromEntries(entries)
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
      if (part?.type === 'text') {
        summary.textLength += part.text?.length ?? 0
      } else if (part?.type === 'image') {
        summary.imageCount += 1
        if (typeof part.image === 'string') {
          summary.maxImageUrlLength = Math.max(
            summary.maxImageUrlLength,
            part.image.length
          )
          if (part.image.startsWith('data:')) {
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

function normalizeApplyPatchCall({ id, input }) {
  return {
    id,
    type: 'apply_patch_call',
    status: 'completed',
    call_id: id,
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
      modelId: AiService.getAiModelId(aiConfig),
      stream,
      systemLength: finalSystem.length,
      messageCount: finalMessages.length,
      messages: finalMessages.map(summarizePromptMessageForLog),
      toolCount: Object.keys(tools).length,
      toolNames: Object.keys(tools),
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
  const finalMessages = normalizeAgentMessages(messages)
  const tools = buildPaperAgentTools(mode)

  logLlmPromptSummary({
    aiConfig,
    finalSystem,
    finalMessages,
    tools,
    stream: true,
  })

  const result = AiService.streamAiText({
    aiConfig,
    instructions: finalSystem,
    messages: finalMessages,
    tools,
    abortSignal,
  })
  const toolCalls = []
  const applyPatchCalls = []
  let text = ''
  let reasoningSummary = ''
  let usage

  for await (const part of result.fullStream) {
    if (part.type === 'reasoning-delta') {
      reasoningSummary += part.text
      emit({ type: 'reasoning_delta', delta: part.text })
      continue
    }

    if (part.type === 'text-delta') {
      text += part.text
      emit({ type: 'text_delta', delta: part.text, phase: 'commentary' })
      continue
    }

    if (part.type === 'tool-call' && part.toolName === 'apply_patch') {
      const call = normalizeApplyPatchCall({
        id: part.toolCallId,
        input: part.input,
      })
      applyPatchCalls.push(call)
      emit({ type: 'apply_patch_call', id: call.id, operation: call.operation })
      continue
    }

    if (part.type === 'tool-call') {
      const call = {
        id: part.toolCallId,
        name: part.toolName,
        input: part.input,
      }
      toolCalls.push(call)
      emit({ type: 'tool_call', ...call })
      continue
    }

    if (part.type === 'finish') {
      usage = part.totalUsage
      continue
    }

    if (part.type === 'error') {
      throw part.error
    }

    if (part.type === 'abort') {
      throw (
        abortSignal?.reason ??
        new DOMException('AI request aborted.', 'AbortError')
      )
    }
  }

  const hasToolCalls = toolCalls.length > 0 || applyPatchCalls.length > 0
  const final = toolCalls.length === 0 && applyPatchCalls.length === 0
  const phase = hasToolCalls || !final ? 'commentary' : 'final_answer'
  const modelId = AiService.getAiModelId(aiConfig)
  const contextBudget = buildContextBudget({ modelId, usage })
  const modelMessages = await result.responseMessages

  logger.info(
    {
      messageLength: text.length,
      reasoningSummaryLength: reasoningSummary.length,
      toolCallCount: toolCalls.length,
      applyPatchCallCount: applyPatchCalls.length,
      final,
      phase,
    },
    'Agent AI stream normalized response'
  )

  return {
    message: text.trim(),
    reasoningSummary: reasoningSummary.trim() || undefined,
    phase,
    toolCalls,
    applyPatchCalls,
    final,
    rawText: text,
    contextBudget,
    modelMessages,
  }
}

export default {
  normalizeAgentMessages,
  runTurnStream,
}
