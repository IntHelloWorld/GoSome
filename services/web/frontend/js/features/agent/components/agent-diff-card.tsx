import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import classnames from 'classnames'
import MaterialIcon from '@/shared/components/material-icon'
import { useEditorManagerContext } from '@/features/ide-react/context/editor-manager-context'
import { useEditorPropertiesContext } from '@/features/ide-react/context/editor-properties-context'
import { findEntityByPath } from '@/features/file-tree/util/path'
import { useFileTreeData } from '@/shared/context/file-tree-data-context'
import { useProjectStructureContext } from '@/features/block-structure'
import useSchemaPanelLayout from '@/features/schema-panel/hooks/use-schema-panel-layout'
import { requestSchemaPanelView } from '@/features/schema-panel/utils/schema-panel-view-events'
import type { AgentOperation } from '../types/agent'
import type { Doc } from '../../../../../types/doc'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'

type DiffDecision =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'conflict'
  | 'cancelled'
type ReviewAction = 'approved' | 'rejected'
type DiffTargetType = 'latex' | 'summary' | 'composer'
type DiffLineKind = 'context' | 'added' | 'removed'
type TargetDoc =
  | { kind: 'doc-id'; docId: string }
  | { kind: 'doc'; doc: Doc }
  | { kind: 'summary'; docId: string; gotoOffset: number }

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
    case 'insert-composer-block':
      return {
        type: 'composer',
        absolutePath: toAbsolutePath(
          `composer/${operation.insertedBlockId ?? operation.targetBlockId}`
        ),
      }
    case 'delete-composer-block':
      return {
        type: 'composer',
        absolutePath: toAbsolutePath(`composer/${operation.blockId}`),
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

function createDiffLines(operation: AgentOperation, t: TFunction): DiffLine[] {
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
    case 'insert-composer-block':
      return [
        {
          id: `${operation.id}-insert`,
          kind: 'added',
          content: operation.insertedBlockId
            ? `${operation.blockType} ${operation.insertedBlockId} ${operation.position} ${operation.targetBlockId}: ${operation.content}`
            : `${operation.blockType} ${operation.position} ${operation.targetBlockId}: ${operation.content}`,
        },
      ]
    case 'delete-composer-block':
      return [
        {
          id: `${operation.id}-delete`,
          kind: 'removed',
          content: operation.deleteProjectFile
            ? t('agent_diff_file', { id: operation.blockId })
            : operation.deleteIncludedFile
              ? t('agent_diff_include_and_file', { id: operation.blockId })
              : operation.mode === 'sectionHeader'
                ? t('agent_diff_section_header_only', { id: operation.blockId })
                : t('agent_diff_block', { id: operation.blockId }),
        },
      ]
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

function normalizeDiffTargetPath(path: string) {
  return path.replace(/^\/+/, '')
}

function getOperationReviewDecision(
  operation: AgentOperation,
  localDecision: DiffDecision
): DiffDecision {
  if (operation.status === 'conflict') {
    return 'conflict'
  }

  if (operation.status === 'cancelled') {
    return 'cancelled'
  }

  if (operation.reviewDecision && operation.reviewDecision !== 'pending') {
    return operation.reviewDecision
  }

  return localDecision
}

function getJumpLine(lines: DiffLine[]) {
  return (
    lines.find(line => typeof line.lineNumber === 'number')?.lineNumber ?? 1
  )
}

export function AgentDiffCard({
  operation,
  onReviewDecision,
}: {
  operation: AgentOperation
  onReviewDecision?: (
    operationId: string,
    reviewDecision: 'approved' | 'rejected'
  ) => boolean | Promise<boolean>
}) {
  const { t } = useTranslation()
  const [localDecision, setLocalDecision] = useState<DiffDecision>('pending')
  const [expanded, setExpanded] = useState(true)
  const [reviewing, setReviewing] = useState(false)
  const [showRejectHint, setShowRejectHint] = useState(false)
  const rejectHintTimeoutRef = useRef<number | null>(null)
  const { fileTreeData } = useFileTreeData()
  const { openDoc, openDocWithId } = useEditorManagerContext()
  const { setShowVisual } = useEditorPropertiesContext()
  const { extractions } = useProjectStructureContext()
  const { openSchemaPanel } = useSchemaPanelLayout()
  const target = getOperationTarget(operation)
  const lines = createDiffLines(operation, t)
  const jumpLine = getJumpLine(lines)
  const targetDoc: TargetDoc | null = useMemo(() => {
    if (operation.type === 'update-summary') {
      for (const extraction of extractions) {
        const paragraph = extraction.paragraphs.find(
          item => item.id === operation.blockId
        )
        if (paragraph) {
          return {
            kind: 'summary' as const,
            docId: extraction.docId,
            gotoOffset: paragraph.from,
          }
        }
      }
    }

    if (target.type !== 'latex') {
      return null
    }

    if (operation.type === 'patch-doc') {
      return { kind: 'doc-id' as const, docId: operation.docId }
    }
    if (operation.type === 'create-doc' && operation.docId) {
      return { kind: 'doc-id' as const, docId: operation.docId }
    }

    if (!fileTreeData) {
      return null
    }

    const result = findEntityByPath(
      fileTreeData,
      normalizeDiffTargetPath(target.absolutePath)
    )
    return result?.type === 'doc'
      ? { kind: 'doc' as const, doc: result.entity }
      : null
  }, [extractions, fileTreeData, operation, target.absolutePath, target.type])
  const decision = getOperationReviewDecision(operation, localDecision)

  const handleOpenTarget = useCallback(async () => {
    if (!targetDoc) {
      return
    }

    if (targetDoc.kind === 'summary') {
      setShowVisual(false)
      openSchemaPanel()
      requestSchemaPanelView('cur_file')
      await openDocWithId(targetDoc.docId, {
        gotoOffset: targetDoc.gotoOffset,
        keepCurrentView: true,
      })
      return
    }

    if (targetDoc.kind === 'doc-id') {
      await openDocWithId(targetDoc.docId, { gotoLine: jumpLine })
      return
    }

    await openDoc(targetDoc.doc, { gotoLine: jumpLine })
  }, [
    jumpLine,
    openDoc,
    openDocWithId,
    openSchemaPanel,
    setShowVisual,
    targetDoc,
  ])

  const handleDecision = async (nextDecision: ReviewAction) => {
    if (!onReviewDecision || reviewing) {
      return
    }

    setReviewing(true)
    let reviewed = false
    try {
      reviewed = await onReviewDecision(operation.id, nextDecision)
    } finally {
      setReviewing(false)
    }
    if (!reviewed) {
      if (nextDecision === 'rejected') {
        if (rejectHintTimeoutRef.current) {
          window.clearTimeout(rejectHintTimeoutRef.current)
        }
        setShowRejectHint(true)
        rejectHintTimeoutRef.current = window.setTimeout(() => {
          setShowRejectHint(false)
        }, 2000)
      }
      return
    }

    setLocalDecision(nextDecision)
    setExpanded(false)
  }

  useEffect(() => {
    return () => {
      if (rejectHintTimeoutRef.current) {
        window.clearTimeout(rejectHintTimeoutRef.current)
      }
    }
  }, [])

  return (
    <div
      className={classnames('agent-diff-card', {
        'agent-diff-card--approved': decision === 'approved',
        'agent-diff-card--rejected': decision === 'rejected',
        'agent-diff-card--conflict': decision === 'conflict',
        'agent-diff-card--cancelled': decision === 'cancelled',
      })}
    >
      <div className="agent-diff-card__header">
        <span className="agent-diff-card__header-main">
          {targetDoc ? (
            <button
              className="agent-diff-card__title agent-diff-card__title-button"
              type="button"
              onClick={handleOpenTarget}
              title={t('agent_open_diff_target', {
                path: target.absolutePath,
                line: jumpLine,
              })}
            >
              {target.absolutePath}
            </button>
          ) : (
            <span className="agent-diff-card__title">
              {target.absolutePath}
            </span>
          )}
        </span>

        <span className="agent-diff-card__header-actions">
          {decision === 'pending' && onReviewDecision && (
            <>
              <span className="agent-diff-card__reject-action">
                {showRejectHint && (
                  <span className="agent-diff-card__reject-hint" role="status">
                    <span
                      className="agent-diff-card__reject-hint-icon"
                      aria-hidden="true"
                    >
                      <MaterialIcon type="warning" />
                    </span>
                    {t('agent_reject_context_changed')}
                  </span>
                )}
                <button
                  className="agent-diff-card__icon-button agent-diff-card__icon-button--reject"
                  type="button"
                  onClick={() => handleDecision('rejected')}
                  aria-label={t('agent_reject_change')}
                  disabled={reviewing}
                >
                  <MaterialIcon type="close" />
                </button>
              </span>
              <button
                className="agent-diff-card__icon-button agent-diff-card__icon-button--approve"
                type="button"
                onClick={() => handleDecision('approved')}
                aria-label={t('agent_approve_change')}
                disabled={reviewing}
              >
                <MaterialIcon type="check" />
              </button>
            </>
          )}
          {decision === 'approved' && (
            <span className="agent-diff-card__review-label agent-diff-card__review-label--approved">
              {t('agent_change_applied')}
            </span>
          )}
          {decision === 'rejected' && (
            <span className="agent-diff-card__review-label agent-diff-card__review-label--rejected">
              {t('agent_change_rejected')}
            </span>
          )}
          {decision === 'conflict' && (
            <span className="agent-diff-card__review-label agent-diff-card__review-label--conflict">
              {t('agent_change_conflict')}
            </span>
          )}
          {decision === 'cancelled' && (
            <span className="agent-diff-card__review-label agent-diff-card__review-label--cancelled">
              {t('agent_change_cancelled')}
            </span>
          )}
          <button
            className="agent-diff-card__icon-button agent-diff-card__icon-button--collapse"
            type="button"
            onClick={() => setExpanded(value => !value)}
            aria-label={t(
              expanded ? 'agent_collapse_diff' : 'agent_expand_diff'
            )}
            aria-expanded={expanded}
          >
            <MaterialIcon type={expanded ? 'expand_less' : 'expand_more'} />
          </button>
        </span>
      </div>

      {expanded && (
        <pre
          className="agent-diff-card__diff"
          aria-label={t('agent_diff_preview')}
        >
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
