import { useCallback, useMemo, useState } from 'react'
import type {
  AgentChatMessage,
  AgentOperation,
  AgentRunStatus,
} from '../types/agent'
import { useAgentContext } from '../utils/build-agent-context'
import { applyAgentOperations } from '../operations/agent-operation-client'

function createId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

function now() {
  return new Date().toISOString()
}

function createFrameworkOperations(
  prompt: string,
  currentDocName = 'main.tex'
): AgentOperation[] {
  const trimmed = prompt.trim()
  const latexPath = `/${currentDocName}`
  const summaryPath = `${latexPath}#summary:introduction`

  return [
    {
      id: createId('op'),
      type: 'patch-doc',
      docId: 'mock-main-doc',
      from: 128,
      to: 214,
      insert: [
        '\\section{Introduction}',
        '',
        'Recent language-model systems have changed how authors draft, revise, and organize technical manuscripts.',
        'This paper studies an agent-assisted workflow where every proposed edit remains reviewable before it is applied.',
        '',
        `\\textbf{Mock request:} ${trimmed}`,
      ].join('\n'),
      resources: [{ kind: 'doc', id: 'mock-main-doc', access: 'write' }],
      reviewDecision: 'pending',
      diffTarget: {
        type: 'latex',
        absolutePath: latexPath,
      },
      diffLines: [
        {
          kind: 'removed',
          content:
            'Language models can help with writing papers, but the workflow is not clear.',
        },
        {
          kind: 'added',
          content:
            'Recent language-model systems have changed how authors draft, revise, and organize technical manuscripts.',
        },
        {
          kind: 'added',
          content:
            'This paper studies an agent-assisted workflow where every proposed edit remains reviewable before it is applied.',
        },
        {
          kind: 'context',
          content: '',
        },
        {
          kind: 'added',
          content: `\\textbf{Mock request:} ${trimmed}`,
        },
      ],
      status: 'proposed',
    },
    {
      id: createId('op'),
      type: 'update-summary',
      blockId: 'mock-introduction-summary',
      summary: [
        'The introduction now frames the work around reviewable agent-assisted manuscript edits.',
        'It emphasizes that generated changes remain pending until the author approves them.',
      ].join('\n'),
      resources: [
        {
          kind: 'summary',
          paragraphId: 'mock-introduction-summary',
          access: 'write',
        },
      ],
      reviewDecision: 'pending',
      diffTarget: {
        type: 'summary',
        absolutePath: summaryPath,
      },
      diffLines: [
        {
          kind: 'removed',
          content: 'The introduction gives background for the paper.',
        },
        {
          kind: 'added',
          content:
            'The introduction now frames the work around reviewable agent-assisted manuscript edits.',
        },
        {
          kind: 'added',
          content:
            'It emphasizes that generated changes remain pending until the author approves them.',
        },
      ],
      status: 'proposed',
    },
    {
      id: createId('op'),
      type: 'delete-entity',
      entityId: `${latexPath}#stale-note`,
      entityType: 'doc',
      reason: 'Remove stale TODO note: "TODO: add transition paragraph before related work."',
      resources: [{ kind: 'doc', id: 'mock-main-doc', access: 'write' }],
      reviewDecision: 'pending',
      diffTarget: {
        type: 'latex',
        absolutePath: latexPath,
      },
      status: 'proposed',
    },
  ]
}

export function useAgentChat() {
  const context = useAgentContext()
  const [messages, setMessages] = useState<AgentChatMessage[]>([])
  const [status, setStatus] = useState<AgentRunStatus>('idle')
  const [pendingOperations, setPendingOperations] = useState<AgentOperation[]>([])
  const [runId, setRunId] = useState(() => createId('run'))

  const sendMessage = useCallback(
    (content: string) => {
      const trimmed = content.trim()
      if (!trimmed || status === 'running' || status === 'applying') {
        return
      }

      const nextRunId = createId('run')
      setRunId(nextRunId)
      setStatus('running')
      setPendingOperations([])
      setMessages(prev => [
        ...prev,
        {
          id: createId('msg'),
          role: 'user',
          kind: 'text',
          content: trimmed,
          createdAt: now(),
        },
        {
          id: createId('msg'),
          role: 'assistant',
          kind: 'status',
          content: 'Building project context in the browser.',
          createdAt: now(),
        },
      ])

      const operations = createFrameworkOperations(
        trimmed,
        context.currentDocName
      )

      setMessages(prev => [
        ...prev,
        {
          id: createId('msg'),
          role: 'assistant',
          kind: 'text',
          content: [
            'Here is a **mock review response** for the current Agent panel UI.',
            '',
            '- Markdown text supports **bold**, `inline code`, and lists.',
            '- The cards below include one LaTeX edit, one Summary update, and one rejected-capable removal preview.',
            '- Approving or rejecting a card should collapse it immediately.',
          ].join('\n'),
          createdAt: now(),
        },
        {
          id: createId('msg'),
          role: 'assistant',
          kind: 'operations',
          operations,
          createdAt: now(),
        },
      ])
      setPendingOperations(operations)
      setStatus('waiting_confirmation')
    },
    [context.currentDocName, status]
  )

  const applyPendingOperations = useCallback(async () => {
    const approvedOperations = pendingOperations.filter(
      operation => operation.reviewDecision === 'approved'
    )

    if (!approvedOperations.length || status === 'applying') {
      return
    }

    setStatus('applying')
    try {
      const result = await applyAgentOperations(
        context.projectId,
        approvedOperations,
        runId
      )

      setMessages(prev => [
        ...prev,
        {
          id: createId('msg'),
          role: 'system',
          kind: 'status',
          content: `Applied ${result.applied.length} operation(s). ${result.skipped.length} skipped, ${result.conflicts.length} conflict(s).`,
          createdAt: now(),
        },
      ])
      setPendingOperations([])
      setStatus('completed')
    } catch (error) {
      setMessages(prev => [
        ...prev,
        {
          id: createId('msg'),
          role: 'system',
          kind: 'error',
          content:
            error instanceof Error
              ? error.message
              : 'Failed to apply agent operations.',
          createdAt: now(),
        },
      ])
      setStatus('error')
    }
  }, [context.projectId, pendingOperations, runId, status])

  const reviewOperation = useCallback(
    (operationId: string, reviewDecision: 'approved' | 'rejected') => {
      const updateOperation = (operation: AgentOperation): AgentOperation =>
        operation.id === operationId
          ? {
              ...operation,
              reviewDecision,
            }
          : operation

      setPendingOperations(prev => prev.map(updateOperation))
      setMessages(prev =>
        prev.map(message =>
          message.kind === 'operations'
            ? {
                ...message,
                operations: message.operations?.map(updateOperation),
              }
            : message
        )
      )
    },
    []
  )

  const cancelRun = useCallback(() => {
    setPendingOperations([])
    setStatus('cancelled')
    setMessages(prev => [
      ...prev,
      {
        id: createId('msg'),
        role: 'system',
        kind: 'status',
        content: 'Agent run cancelled.',
        createdAt: now(),
      },
    ])
  }, [])

  return useMemo(
    () => ({
      messages,
      status,
      pendingOperations,
      sendMessage,
      applyPendingOperations,
      cancelRun,
      reviewOperation,
    }),
    [
      applyPendingOperations,
      cancelRun,
      messages,
      pendingOperations,
      reviewOperation,
      sendMessage,
      status,
    ]
  )
}
