import { useState } from 'react'
import classnames from 'classnames'
import MaterialIcon from '@/shared/components/material-icon'
import type { AgentOperation } from '../types/agent'

type DiffDecision = 'pending' | 'approved' | 'rejected'
type DiffTargetType = 'latex' | 'summary'
type DiffLineKind = 'context' | 'added' | 'removed'

interface DiffLine {
  id: string
  kind: DiffLineKind
  content: string
  lineNumber?: number
}

function toAbsolutePath(path: string) {
  if (!path) {
    return '/unknown'
  }
  return path.startsWith('/') ? path : `/${path}`
}

function getOperationTarget(operation: AgentOperation): {
  type: DiffTargetType
  absolutePath: string
} {
  if (operation.diffTarget) {
    return operation.diffTarget
  }

  switch (operation.type) {
    case 'create-doc':
      return {
        type: 'latex',
        absolutePath: toAbsolutePath(operation.path),
      }
    case 'update-summary':
      return {
        type: 'summary',
        absolutePath: toAbsolutePath(`summary/${operation.blockId}`),
      }
    case 'replace-paragraph-source':
      return {
        type: 'latex',
        absolutePath: toAbsolutePath(`paragraph/${operation.blockId}.tex`),
      }
    case 'patch-doc':
      return {
        type: 'latex',
        absolutePath: toAbsolutePath(`doc/${operation.docId}.tex`),
      }
    case 'delete-entity':
      return {
        type: 'latex',
        absolutePath: toAbsolutePath(operation.entityId),
      }
    default:
      return {
        type: 'latex',
        absolutePath: '/unknown',
      }
  }
}

function createDiffLines(operation: AgentOperation): DiffLine[] {
  if (operation.diffLines) {
    return operation.diffLines
      .filter(line => !line.content.trim().startsWith('@@'))
      .map((line, index) => ({
        id: `${operation.id}-diff-${index}`,
        ...line,
      }))
  }

  switch (operation.type) {
    case 'create-doc':
      return operation.content.split('\n').map((line, index) => ({
        id: `${operation.id}-added-${index}`,
        kind: 'added',
        content: line,
      }))
    case 'update-summary':
      return operation.summary.split('\n').map((line, index) => ({
        id: `${operation.id}-summary-${index}`,
        kind: 'added',
        content: line,
      }))
    case 'replace-paragraph-source':
      return operation.latex.split('\n').map((line, index) => ({
        id: `${operation.id}-latex-${index}`,
        kind: 'added',
        content: line,
      }))
    case 'patch-doc':
      return operation.insert.split('\n').map((line, index) => ({
        id: `${operation.id}-patch-${index}`,
        kind: 'added' as const,
        content: line,
      }))
    case 'delete-entity':
      return [
        {
          id: `${operation.id}-delete`,
          kind: 'removed',
          content: operation.reason,
        },
      ]
    default:
      return []
  }
}

export function AgentDiffCard({
  operation,
  onReviewDecision,
}: {
  operation: AgentOperation
  onReviewDecision?: (
    operationId: string,
    reviewDecision: 'approved' | 'rejected'
  ) => void
}) {
  const [localDecision, setLocalDecision] = useState<DiffDecision>('pending')
  const [expanded, setExpanded] = useState(true)
  const target = getOperationTarget(operation)
  const lines = createDiffLines(operation)
  const decision = operation.reviewDecision ?? localDecision

  const handleDecision = (nextDecision: DiffDecision) => {
    if (nextDecision !== 'pending') {
      onReviewDecision?.(operation.id, nextDecision)
    }
    setLocalDecision(nextDecision)
    setExpanded(false)
  }

  return (
    <div
      className={classnames('agent-diff-card', {
        'agent-diff-card--approved': decision === 'approved',
        'agent-diff-card--rejected': decision === 'rejected',
      })}
    >
      <div className="agent-diff-card__header">
        <span className="agent-diff-card__header-main">
          <span className="agent-diff-card__title">{target.absolutePath}</span>
        </span>

        <span className="agent-diff-card__header-actions">
          {decision === 'pending' && (
            <>
              <button
                className="agent-diff-card__icon-button agent-diff-card__icon-button--reject"
                type="button"
                onClick={() => handleDecision('rejected')}
                aria-label="Reject change"
              >
                <MaterialIcon type="close" />
              </button>
              <button
                className="agent-diff-card__icon-button agent-diff-card__icon-button--approve"
                type="button"
                onClick={() => handleDecision('approved')}
                aria-label="Approve change"
              >
                <MaterialIcon type="check" />
              </button>
            </>
          )}
          <button
            className="agent-diff-card__icon-button agent-diff-card__icon-button--collapse"
            type="button"
            onClick={() => setExpanded(value => !value)}
            aria-label={expanded ? 'Collapse diff' : 'Expand diff'}
            aria-expanded={expanded}
          >
            <MaterialIcon type={expanded ? 'expand_less' : 'expand_more'} />
          </button>
        </span>
      </div>

      {expanded && (
        <pre className="agent-diff-card__diff" aria-label="Diff preview">
          {lines.map((line, index) => (
            <span
              className={`agent-diff-card__line agent-diff-card__line--${line.kind}`}
              key={line.id}
            >
              <span className="agent-diff-card__line-number">
                {line.lineNumber ?? index + 1}
              </span>
              <span className="agent-diff-card__line-prefix">
                {line.kind === 'added'
                  ? '+'
                  : line.kind === 'removed'
                    ? '-'
                    : ' '}
              </span>
              <span className="agent-diff-card__line-content">
                {line.content || ' '}
              </span>
            </span>
          ))}
        </pre>
      )}
    </div>
  )
}
