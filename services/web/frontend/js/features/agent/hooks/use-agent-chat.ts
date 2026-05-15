import { useCallback, useState } from 'react'
import type {
  AgentChatMessage,
  AgentOperation,
  AgentRunStatus,
} from '../types/agent'
import { useAgentContext } from '../utils/build-agent-context'
import { runAgentTurn, type AgentTurnMessage } from '../operations/agent-ai-client'
import { useAgentTools } from '../runtime/use-agent-tools'
import { buildAgentSystemPrompt } from '../prompts/agent-prompts'
import { useAiConfig } from '@/features/schema-panel/hooks/use-ai-config'

const MAX_AGENT_STEPS = 8

function createId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

function now() {
  return new Date().toISOString()
}

function toToolMessage(
  toolName: string,
  toolCallId: string,
  result: unknown
): AgentTurnMessage {
  return {
    role: 'tool',
    toolName,
    toolCallId,
    content:
      typeof result === 'string' ? result : JSON.stringify(result, null, 2),
  }
}

export function useAgentChat() {
  const context = useAgentContext()
  const tools = useAgentTools()
  const aiConfig = useAiConfig()
  const [messages, setMessages] = useState<AgentChatMessage[]>([])
  const [status, setStatus] = useState<AgentRunStatus>('idle')
  const [pendingOperations, setPendingOperations] = useState<AgentOperation[]>([])
  const [runId, setRunId] = useState(() => createId('run'))

  const appendMessage = useCallback((message: AgentChatMessage) => {
    setMessages(prev => [...prev, message])
  }, [])

  const sendMessage = useCallback(
    async (content: string) => {
      const trimmed = content.trim()
      if (!trimmed || status === 'running' || status === 'applying') {
        return
      }

      const nextRunId = createId('run')
      const appliedPatchCallIds = new Set<string>()
      const nextMessages: AgentTurnMessage[] = [
        {
          role: 'user',
          content: trimmed,
        },
      ]
      const appliedOperations: AgentOperation[] = []
      setRunId(nextRunId)
      setStatus('running')
      setPendingOperations([])
      appendMessage({
        id: createId('msg'),
        role: 'user',
        kind: 'text',
        content: trimmed,
        createdAt: now(),
      })
      appendMessage({
        id: createId('msg'),
        role: 'assistant',
        kind: 'status',
        content: 'Building project skeleton and running browser tools.',
        createdAt: now(),
      })

      try {
        for (let step = 0; step < MAX_AGENT_STEPS; step += 1) {
          const operationCountBeforeStep = appliedOperations.length
          let stepHadFailedToolResult = false
          const response = await runAgentTurn(context.projectId, {
            system: buildAgentSystemPrompt(context),
            messages: nextMessages,
            aiConfig: {
              model: aiConfig.model,
              baseUrl: aiConfig.baseUrl,
              apiKey: aiConfig.apiKey ?? undefined,
            },
          })

          if (response.message) {
            appendMessage({
              id: createId('msg'),
              role: 'assistant',
              kind: 'text',
              content: response.message,
              createdAt: now(),
            })
            nextMessages.push({
              role: 'assistant',
              content: response.message,
            })
          }

          for (const toolCall of response.toolCalls ?? []) {
            const result = await tools.runToolCall(toolCall)
            const operation =
              result &&
              typeof result === 'object' &&
              'operation' in result
                ? (result.operation as AgentOperation)
                : null
            if (operation) {
              appliedOperations.push(operation)
            }
            nextMessages.push(toToolMessage(toolCall.name, toolCall.id, result))
          }

          for (const patchCall of response.applyPatchCalls ?? []) {
            if (appliedPatchCallIds.has(patchCall.id)) {
              continue
            }
            appliedPatchCallIds.add(patchCall.id)
            try {
              const operation = await tools.applyPatchCall(patchCall)
              appliedOperations.push(operation)
              nextMessages.push(
                toToolMessage('apply_patch', patchCall.id, {
                  status: 'completed',
                  operation,
                })
              )
            } catch (error) {
              stepHadFailedToolResult = true
              nextMessages.push(
                toToolMessage('apply_patch', patchCall.id, {
                  status: 'failed',
                  output:
                    error instanceof Error
                      ? error.message
                      : 'Patch could not be applied.',
                })
              )
            }
          }

          const stepOperations = appliedOperations.slice(operationCountBeforeStep)
          if (stepOperations.length) {
            appendMessage({
              id: createId('msg'),
              role: 'assistant',
              kind: 'operations',
              operations: stepOperations,
              createdAt: now(),
            })
          }

          if (
            !stepHadFailedToolResult &&
            (response.final ||
              (!response.toolCalls?.length && !response.applyPatchCalls?.length))
          ) {
            setPendingOperations(appliedOperations)
            setStatus('completed')
            return
          }
        }

        throw new Error('Agent stopped after reaching the step limit.')
      } catch (error) {
        appendMessage({
          id: createId('msg'),
          role: 'system',
          kind: 'error',
          content:
            error instanceof Error ? error.message : 'Agent run failed.',
          createdAt: now(),
        })
        setPendingOperations(appliedOperations)
        setStatus('error')
      }
    },
    [aiConfig, appendMessage, context, status, tools]
  )

  const applyPendingOperations = useCallback(async () => {
    appendMessage({
      id: createId('msg'),
      role: 'system',
      kind: 'status',
      content: 'Agent changes were already applied in the browser.',
      createdAt: now(),
    })
    setPendingOperations([])
    setStatus('completed')
  }, [appendMessage])

  const reviewOperation = useCallback(
    async (operationId: string, reviewDecision: 'approved' | 'rejected') => {
      const operation = pendingOperations.find(item => item.id === operationId)
      if (!operation || reviewDecision !== 'rejected' || !operation.rollback) {
        return
      }

      try {
        await tools.rollbackOperation(operation.rollback)
        setPendingOperations(prev =>
          prev.map(item =>
            item.id === operationId
              ? { ...item, reviewDecision, status: 'skipped' }
              : item
          )
        )
      } catch (error) {
        appendMessage({
          id: createId('msg'),
          role: 'system',
          kind: 'error',
          content:
            error instanceof Error
              ? error.message
              : 'Rollback failed because the document changed.',
          createdAt: now(),
        })
      }
    },
    [appendMessage, pendingOperations, tools]
  )

  const cancelRun = useCallback(() => {
    setStatus('cancelled')
    setPendingOperations([])
    appendMessage({
      id: createId('msg'),
      role: 'system',
      kind: 'status',
      content: 'Agent run cancelled.',
      createdAt: now(),
    })
  }, [appendMessage])

  return {
    messages,
    status,
    pendingOperations,
    runId,
    sendMessage,
    applyPendingOperations,
    cancelRun,
    reviewOperation,
  }
}
