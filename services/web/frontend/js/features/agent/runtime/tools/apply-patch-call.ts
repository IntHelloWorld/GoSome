import type {
  AgentApplyPatchCall,
  AgentOperation,
  AgentTurnOrigin,
} from '../../types/agent'
import { applyUnifiedPatchToText } from '../apply-patch'
import type { ApplyPatchContext } from './types'
import {
  getLineNumberAtOffset,
  normalizePath,
} from './source-utils'
import { agentFixableError, ERROR_TYPE } from '../agent-errors'

type PatchApplicationMode = 'apply' | 'preview'

function createDiffLines(
  diff: string,
  sourceText: string,
  from: number
): AgentOperation['diffLines'] {
  let oldLineNumber = getLineNumberAtOffset(sourceText, from)
  let newLineNumber = oldLineNumber
  return diff
    .replace(/\r\n/g, '\n')
    .split('\n')
    .filter(
      line =>
        line &&
        !line.startsWith('@@') &&
        !line.startsWith('---') &&
        !line.startsWith('+++')
    )
    .map(line => {
      if (line.startsWith('+')) {
        const lineNumber = newLineNumber
        newLineNumber += 1
        return {
          kind: 'added' as const,
          content: line.slice(1),
          lineNumber,
        }
      }
      if (line.startsWith('-')) {
        const lineNumber = oldLineNumber
        oldLineNumber += 1
        return {
          kind: 'removed' as const,
          content: line.slice(1),
          lineNumber,
        }
      }
      const lineNumber = newLineNumber
      oldLineNumber += 1
      newLineNumber += 1
      return {
        kind: 'context' as const,
        content: line.startsWith(' ') ? line.slice(1) : line,
        lineNumber,
      }
    })
}

export async function applyPatchCallTool(
  call: AgentApplyPatchCall,
  context: ApplyPatchContext,
  origin: AgentTurnOrigin,
  mode: PatchApplicationMode = 'apply'
): Promise<AgentOperation> {
  const { resolveDocByPath, ensureSourceDocumentAccess, createOperationId } =
    context
  const resolved = resolveDocByPath(call.operation.path)
  if (!resolved) {
    throw agentFixableError(
      ERROR_TYPE.TARGET_NOT_FOUND,
      `No source document found for ${call.operation.path}.`
    )
  }

  const access = await ensureSourceDocumentAccess(resolved.docId, resolved.path)
  const applied = applyUnifiedPatchToText(access.text, call.operation.diff)
  if (mode === 'apply') {
    await access.applyFullText(applied.nextText, { origin })
  }

  return {
    id: call.id || createOperationId(),
    origin,
    type: 'patch-doc',
    docId: resolved.docId,
    path: call.operation.path,
    from: applied.from,
    to: applied.to,
    insert: applied.insert,
    resources: [{ kind: 'doc', id: resolved.docId, access: 'write' }],
    reviewDecision: 'pending',
    status: mode === 'apply' ? 'applied' : 'proposed',
    diffTarget: {
      type: 'latex',
      absolutePath: `/${normalizePath(call.operation.path)}`,
    },
    diffLines: createDiffLines(call.operation.diff, access.text, applied.from),
    rollback: {
      type: 'patch-doc',
      docId: resolved.docId,
      path: call.operation.path,
      beforeText: applied.beforeText,
      afterText: applied.afterText,
    },
  }
}
