import { useEffect, useMemo, useRef } from 'react'
import { useAgentContext } from '@/features/agent/utils/build-agent-context'
import { useAgentTools } from '@/features/agent/runtime/use-agent-tools'
import {
  closeAgentRuntimeSession,
  openAgentRuntimeSession,
  runAgentTurnStream,
  type AgentTurnMessage,
} from '@/features/agent/operations/agent-ai-client'
import { buildAgentSystemPrompt } from '@/features/agent/prompts/agent-prompts'
import { useAgentSettings } from '@/features/agent/hooks/use-agent-settings'
import {
  AgentRuntimeError,
  ERROR_TYPE,
} from '@/features/agent/runtime/agent-errors'
import type {
  AgentMode,
  AgentStreamEvent,
  AgentToolCall,
  AgentTurnOrigin,
  PaperAgentTool,
} from '@/features/agent/types/agent'
import { createId } from '@/features/agent/utils/create-id'
import { t } from 'i18next'
import { useProjectBlocks } from '@/features/composer/context/project-blocks-context'
import type { ComposerSummaryAgentGenerator } from '@/features/composer/hooks/use-composer-summary-generation'

const PAPER_WRITING_SKILL = 'paper-latex-writing'
const MAX_AGENT_TASK_STEPS = 8

const SUMMARY_TOOLS = new Set<PaperAgentTool>([
  'loadSkill',
  'readSource',
  'searchSource',
])

const DOCUMENT_TOOLS = new Set<PaperAgentTool>([
  'loadSkill',
  'readSource',
  'searchSource',
])

function taskError(message: string) {
  return new AgentRuntimeError({
    errorType: ERROR_TYPE.INVALID_TOOL_INPUT,
    recoverability: 'fatal',
    message,
  })
}

function toToolMessage(
  toolName: string,
  toolCallId: string,
  result: unknown
): AgentTurnMessage {
  return {
    role: 'tool',
    content: [
      {
        type: 'tool-result',
        toolName,
        toolCallId,
        output: {
          type: 'text',
          value:
            typeof result === 'string'
              ? result
              : JSON.stringify(result, null, 2),
        },
      },
    ],
  }
}

function formatLanguage(language: string) {
  if (language === 'zh') {
    return 'Chinese'
  }
  if (language === 'en') {
    return 'English'
  }
  return language
}

function buildSummaryTaskInstructions(params: {
  targetBlockId: string
  paragraphId: string
  sectionTitle?: string
  language: string
}) {
  return `Task: generate a Composer summary for exactly one current paragraph block.
Target blockId: ${params.targetBlockId}
Target paragraphId: ${params.paragraphId}
Section title: ${params.sectionTitle || '(none)'}
Output language: ${formatLanguage(params.language)}

Rules:
- This is a fixed background task, not a conversation.
- Read the target block source before answering, and read nearby context when needed.
- You may read source and search source for context, but you must not call tools that write project state.
- The final answer must be the exact replacement summary text for the target paragraph only.
- Do not include Markdown fences, explanations, headings, bullet wrappers, or marker comments.
- The summary must be concise and actionable: state the paragraph purpose, claim, evidence, logical role, and relation to nearby blocks.
`
}

function buildDocumentTaskInstructions(params: {
  targetBlockId: string
  paragraphId: string
  sectionTitle?: string
  language: string
}) {
  return `Task: generate replacement LaTeX source for exactly one current paragraph block.
Target blockId: ${params.targetBlockId}
Target paragraphId: ${params.paragraphId}
Section title: ${params.sectionTitle || '(none)'}
Output language: ${formatLanguage(params.language)}

Rules:
- This is a fixed background task, not a conversation.
- You may read source and search source for context, but you must not call tools that write project state.
- The final answer must be the exact replacement LaTeX source for the target paragraph only.
- Do not include Markdown fences, explanations, headings, bullet wrappers, or Composer marker comments.
- Do not modify, summarize, or rewrite neighboring blocks.`
}

function getToolActivityText(toolName: PaperAgentTool) {
  if (toolName === 'loadSkill') {
    return t('schema_panel_agent_loading_rules')
  }
  if (toolName === 'readSource') {
    return t('schema_panel_agent_reading_source')
  }
  if (toolName === 'searchSource') {
    return t('schema_panel_agent_searching_source')
  }
  if (toolName === 'editSummary') {
    return t('schema_panel_agent_updating_summary')
  }
  return t('schema_panel_agent_running_tool')
}

function throwIfAborted(signal: AbortSignal) {
  if (signal.aborted) {
    throw new DOMException('Agent run cancelled.', 'AbortError')
  }
}

async function runAgentTask(params: {
  projectId: string
  mode: AgentMode
  system: string
  initialMessage: AgentTurnMessage
  allowedTools: Set<PaperAgentTool>
  tools: ReturnType<typeof useAgentTools>
  modelId?: string
  signal: AbortSignal
  validateToolCall?: (toolCall: AgentToolCall) => void
  onToolResult?: (toolCall: AgentToolCall, result: unknown) => void
  summarySyncStatus?: 'synced' | 'source_stale'
  onFinalTextDelta?: (delta: string) => void
  onFinalText?: (text: string) => void
  onCompletedText?: (
    text: string,
    origin: AgentTurnOrigin
  ) => void | Promise<void>
  onActivity?: (activityText: string) => void
}) {
  const sessionId = createId('schema-agent-task')
  const clientInstanceId = createId('schema-agent-client')
  const turnId = createId('turn')
  const runId = createId('run')
  const origin: AgentTurnOrigin = {
    kind: 'agent-turn',
    sessionId,
    turnId,
    runId,
    timestamp: Date.now(),
    phase: 'formatter',
  }
  let stateVersion: number | undefined
  let nextMessages: AgentTurnMessage[] = [params.initialMessage]
  let sessionOpened = false

  params.tools.beginAgentTurn(origin)
  try {
    throwIfAborted(params.signal)
    params.onActivity?.(t('schema_panel_agent_preparing_task'))
    const state = await openAgentRuntimeSession(params.projectId, {
      sessionId,
      clientInstanceId,
      system: params.system,
      messages: [],
      mode: params.mode,
      reset: true,
    })
    sessionOpened = true
    stateVersion = state.stateVersion
    throwIfAborted(params.signal)
    params.onActivity?.(t('schema_panel_agent_preparing_context'))

    for (let step = 0; step < MAX_AGENT_TASK_STEPS; step += 1) {
      throwIfAborted(params.signal)
      const streamedToolCalls: AgentToolCall[] = []
      let finalText = ''
      let doneResponse:
        | Extract<AgentStreamEvent, { type: 'done' }>
        | undefined

      await runAgentTurnStream(
        params.projectId,
        {
          sessionId,
          clientInstanceId,
          stateVersion,
          messages: nextMessages,
          mode: params.mode,
          aiConfig: params.modelId ? { modelId: params.modelId } : undefined,
        },
        event => {
          throwIfAborted(params.signal)
          if (event.type === 'text_delta') {
            if (event.phase === 'final_answer') {
              params.onActivity?.(t('schema_panel_agent_writing_result'))
              finalText += event.delta
              params.onFinalTextDelta?.(event.delta)
            }
            return
          }

          if (event.type === 'tool_call') {
            params.onActivity?.(getToolActivityText(event.name))
            streamedToolCalls.push({
              id: event.id,
              name: event.name,
              input: event.input,
            })
            return
          }

          if (event.type === 'apply_patch_call') {
            throw taskError('Schema panel Agent tasks cannot edit source files.')
          }

          if (event.type === 'done') {
            doneResponse = event
            if (event.stateVersion) {
              stateVersion = event.stateVersion
            }
            return
          }

          if (event.type === 'error') {
            throw new AgentRuntimeError({
              errorType: event.code ?? ERROR_TYPE.UNKNOWN_ERROR,
              recoverability: event.recoverability ?? 'fatal',
              message: event.message,
              code: event.code,
            })
          }

          if (event.type === 'cancelled') {
            throw new DOMException('Agent run cancelled.', 'AbortError')
          }
        },
        params.signal
      )

      throwIfAborted(params.signal)
      const toolCalls = doneResponse?.toolCalls?.length
        ? doneResponse.toolCalls
        : streamedToolCalls
      if (doneResponse?.applyPatchCalls?.length) {
        throw taskError('Schema panel Agent tasks cannot edit source files.')
      }

      if (toolCalls.length === 0) {
        const completedText = finalText || doneResponse?.message || ''
        if (completedText) {
          params.onFinalText?.(completedText)
          throwIfAborted(params.signal)
          await params.onCompletedText?.(completedText, origin)
        }
        return completedText
      }

      nextMessages = []
      for (const toolCall of toolCalls) {
        throwIfAborted(params.signal)
        if (!params.allowedTools.has(toolCall.name)) {
          throw taskError(
            `Schema panel Agent task cannot call ${toolCall.name}.`
          )
        }
        params.validateToolCall?.(toolCall)
        params.onActivity?.(getToolActivityText(toolCall.name))
        const result = await params.tools.runToolCall(toolCall, {
          summarySyncStatus: params.summarySyncStatus,
        })
        throwIfAborted(params.signal)
        params.onToolResult?.(toolCall, result)
        params.onActivity?.(t('schema_panel_agent_processing_result'))
        nextMessages.push(toToolMessage(toolCall.name, toolCall.id, result))
      }
    }

    throw taskError('Schema panel Agent task exceeded the maximum tool steps.')
  } finally {
    params.tools.endAgentTurn()
    if (sessionOpened) {
      void closeAgentRuntimeSession(params.projectId, {
        sessionId,
        clientInstanceId,
      }).catch(error => {
        console.error('[SchemaPanelAgentGeneration] Failed to close task', error)
      })
    }
  }
}

export function useSchemaPanelAgentGeneration(): ComposerSummaryAgentGenerator {
  const context = useAgentContext()
  const settings = useAgentSettings()
  const composerTools = useAgentTools('composer')
  const readerTools = useAgentTools('reader')
  const { getBlockByParagraphId, saveParagraphSummaryForBlock } =
    useProjectBlocks()
  const activeTaskRef = useRef(false)
  const promptSettings = useMemo(
    () => ({
      summaryLanguage: settings.summaryLanguage,
      bodyLanguage: settings.bodyLanguage,
    }),
    [settings.bodyLanguage, settings.summaryLanguage]
  )

  return useMemo(
    () => ({
      async generateSummary({
        projectId,
        paragraphId,
        paragraphText,
        language,
        sectionTitle,
        currentSummaryText,
        expectedVersion,
        onChunk,
        onActivity,
        signal,
      }) {
        if (activeTaskRef.current) {
          throw taskError('Another schema panel Agent task is already running.')
        }
        activeTaskRef.current = true
        try {
          const targetBlock = getBlockByParagraphId(paragraphId)
          if (!targetBlock) {
            throw taskError(`No Composer block found for ${paragraphId}.`)
          }
          let generated = ''
          const system = buildAgentSystemPrompt(
            context,
            'composer',
            promptSettings,
            {
              forceLoadedSkillNames: [PAPER_WRITING_SKILL],
              taskInstructions: buildSummaryTaskInstructions({
                targetBlockId: targetBlock.id,
                paragraphId,
                sectionTitle,
                language,
              }),
            }
          )

          await runAgentTask({
            projectId,
            mode: 'composer',
            system,
            initialMessage: {
              role: 'user',
              content: `Generate the summary for block ${targetBlock.id}.

Current paragraph source:
${paragraphText}

Current summary:
${currentSummaryText || '(empty)'}`,
            },
            allowedTools: SUMMARY_TOOLS,
            tools: composerTools,
            modelId: settings.defaultModelId,
            signal,
            onActivity,
            onFinalText: text => {
              if (!generated) {
                generated = text
                onChunk?.(text)
              }
            },
            onFinalTextDelta: delta => {
              generated += delta
              onChunk?.(delta)
            },
            onCompletedText: async (text, origin) => {
              await saveParagraphSummaryForBlock(targetBlock, text, {
                origin,
                syncStatus: 'synced',
                expectedVersion,
              })
            },
          })

          if (!generated.trim()) {
            throw taskError('Summary task finished without generated summary.')
          }
          return generated
        } finally {
          activeTaskRef.current = false
        }
      },

      async generateDocument({
        projectId,
        paragraphId,
        summary,
        language,
        sectionTitle,
        signal,
        onChunk,
        onActivity,
      }) {
        if (activeTaskRef.current) {
          throw taskError('Another schema panel Agent task is already running.')
        }
        activeTaskRef.current = true
        try {
          const targetBlock = getBlockByParagraphId(paragraphId)
          if (!targetBlock) {
            throw taskError(`No Composer block found for ${paragraphId}.`)
          }
          let generated = ''
          const system = buildAgentSystemPrompt(
            context,
            'reader',
            promptSettings,
            {
              forceLoadedSkillNames: [PAPER_WRITING_SKILL],
              taskInstructions: buildDocumentTaskInstructions({
                targetBlockId: targetBlock.id,
                paragraphId,
                sectionTitle,
                language,
              }),
            }
          )

          await runAgentTask({
            projectId,
            mode: 'reader',
            system,
            initialMessage: {
              role: 'user',
              content: `Generate replacement source for block ${targetBlock.id}.

Composer summary:
${summary}

Current source:
${targetBlock.content || '(empty)'}`,
            },
            allowedTools: DOCUMENT_TOOLS,
            tools: readerTools,
            modelId: settings.defaultModelId,
            signal,
            onActivity,
            onFinalText: text => {
              if (!generated) {
                generated = text
                onChunk(text)
              }
            },
            onFinalTextDelta: delta => {
              generated += delta
              onChunk(delta)
            },
          })

          if (!generated.trim()) {
            throw taskError('Document task finished without generated source.')
          }
          return generated
        } finally {
          activeTaskRef.current = false
        }
      },
    }),
    [
      activeTaskRef,
      composerTools,
      context,
      getBlockByParagraphId,
      promptSettings,
      readerTools,
      saveParagraphSummaryForBlock,
      settings.defaultModelId,
    ]
  )
}

export function useRegisterSchemaPanelAgentGeneration() {
  const generator = useSchemaPanelAgentGeneration()
  const { registerSummaryAgentGenerator } = useProjectBlocks()

  useEffect(() => {
    registerSummaryAgentGenerator(generator)
    return () => registerSummaryAgentGenerator(null)
  }, [generator, registerSummaryAgentGenerator])
}
