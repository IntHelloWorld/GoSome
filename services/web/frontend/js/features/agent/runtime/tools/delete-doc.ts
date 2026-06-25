import { syncDelete } from '@/features/file-tree/util/sync-mutation'
import { findEntityByPath } from '@/features/file-tree/util/path'
import type { AgentOperation, AgentToolCall } from '../../types/agent'
import type { DeleteDocContext } from './types'
import { normalizePath } from './source-utils'
import { agentFixableError, ERROR_TYPE } from '../agent-errors'

function normalizeOptionalString(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function resolveDeleteTarget(
  toolCall: AgentToolCall,
  context: DeleteDocContext
) {
  const path = normalizeOptionalString(toolCall.input.path)

  if (!path) {
    throw agentFixableError(
      ERROR_TYPE.INVALID_TOOL_INPUT,
      'deleteDoc requires path.'
    )
  }

  const normalizedPath = normalizePath(path)
  if (!normalizedPath.endsWith('.tex')) {
    throw agentFixableError(
      ERROR_TYPE.INVALID_TOOL_INPUT,
      'deleteDoc path must be a .tex file.'
    )
  }

  const match = findEntityByPath(context.fileTreeData, normalizedPath)
  if (match?.type !== 'doc') {
    throw agentFixableError(
      ERROR_TYPE.TARGET_NOT_FOUND,
      `deleteDoc target is not a project document: ${path}`
    )
  }

  return {
    docId: match.entity._id,
    path: normalizedPath,
  }
}

export async function deleteDocTool(
  toolCall: AgentToolCall,
  context: DeleteDocContext
) {
  const { projectId, createOperationId, getOrigin } = context
  const target = resolveDeleteTarget(toolCall, context)

  await syncDelete(projectId, 'doc', target.docId, { origin: getOrigin() })

  const operation: AgentOperation = {
    id: toolCall.id || createOperationId(),
    type: 'delete-entity',
    entityId: target.docId,
    entityType: 'doc',
    reason: `Deleted project document: ${target.path}`,
    resources: [
      { kind: 'file-tree', access: 'write' },
      { kind: 'doc', id: target.docId, access: 'write' },
    ],
    reviewDecision: 'approved',
    status: 'applied',
    diffTarget: {
      type: 'latex',
      absolutePath: `/${target.path}`,
    },
    diffLines: [
      {
        kind: 'removed',
        content: `File: ${target.path}`,
      },
    ],
  }

  return {
    status: 'applied',
    docId: target.docId,
    path: target.path,
    operation,
  }
}
