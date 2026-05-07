import type { AgentOperation, AgentOperationResource } from '../types/agent'

export const DEFAULT_AGENT_CONCURRENCY = {
  llm: 3,
  apply: 2,
  fileTreeWrite: 1,
  docWritePerDoc: 1,
}

export interface AgentOperationTask<T = unknown> {
  operation: AgentOperation
  run: (operation: AgentOperation) => Promise<T>
}

export interface AgentOperationTaskResult<T = unknown> {
  operationId: string
  ok: boolean
  value?: T
  error?: Error
}

function resourceKey(resource: AgentOperationResource) {
  switch (resource.kind) {
    case 'doc':
      return `doc:${resource.id}`
    case 'file-tree':
      return 'file-tree'
    case 'summary':
      return `summary:${resource.paragraphId}`
    case 'composer-block':
      return `composer-block:${resource.blockId}`
    default:
      return 'unknown'
  }
}

function hasWriteConflict(
  left: AgentOperationResource,
  right: AgentOperationResource
) {
  if (resourceKey(left) !== resourceKey(right)) {
    return false
  }

  return left.access === 'write' || right.access === 'write'
}

function canRunWithActiveTasks(
  operation: AgentOperation,
  activeOperations: AgentOperation[]
) {
  return activeOperations.every(activeOperation =>
    operation.resources.every(resource =>
      activeOperation.resources.every(
        activeResource => !hasWriteConflict(resource, activeResource)
      )
    )
  )
}

function dependenciesSatisfied(
  operation: AgentOperation,
  completedOperationIds: Set<string>
) {
  return (operation.dependsOn ?? []).every(operationId =>
    completedOperationIds.has(operationId)
  )
}

export async function runAgentOperationTasks<T>(
  tasks: AgentOperationTask<T>[],
  options: { concurrency?: number; signal?: AbortSignal } = {}
): Promise<AgentOperationTaskResult<T>[]> {
  const concurrency = Math.max(1, options.concurrency ?? DEFAULT_AGENT_CONCURRENCY.apply)
  const pending = [...tasks]
  const active = new Map<string, AgentOperation>()
  const completed = new Set<string>()
  const results: AgentOperationTaskResult<T>[] = []

  return await new Promise(resolve => {
    const schedule = () => {
      if (options.signal?.aborted) {
        while (pending.length) {
          const task = pending.shift()!
          results.push({
            operationId: task.operation.id,
            ok: false,
            error: new DOMException('Agent operation run aborted.', 'AbortError'),
          })
        }
      }

      if (pending.length === 0 && active.size === 0) {
        resolve(results)
        return
      }

      while (active.size < concurrency) {
        const index = pending.findIndex(
          task =>
            dependenciesSatisfied(task.operation, completed) &&
            canRunWithActiveTasks(task.operation, Array.from(active.values()))
        )

        if (index === -1) {
          if (active.size === 0) {
            while (pending.length) {
              const task = pending.shift()!
              results.push({
                operationId: task.operation.id,
                ok: false,
                error: new Error(
                  'Agent operation dependencies could not be resolved.'
                ),
              })
            }
            resolve(results)
            return
          }
          break
        }

        const [task] = pending.splice(index, 1)
        active.set(task.operation.id, task.operation)

        void task
          .run(task.operation)
          .then(value => {
            results.push({
              operationId: task.operation.id,
              ok: true,
              value,
            })
          })
          .catch(error => {
            results.push({
              operationId: task.operation.id,
              ok: false,
              error:
                error instanceof Error
                  ? error
                  : new Error('Agent operation failed.'),
            })
          })
          .finally(() => {
            active.delete(task.operation.id)
            completed.add(task.operation.id)
            schedule()
          })
      }
    }

    schedule()
  })
}
