import React, { useCallback, useEffect, useRef, useState } from 'react'
import classnames from 'classnames'
import { useTranslation } from 'react-i18next'
import MaterialIcon from '@/shared/components/material-icon'
import SchemaPanelStatusIcon from '@/features/schema-panel/components/schema-panel-status-icon'
import type { ComposerBlock, ComposerSyncStatus } from '../types/composer'

interface ComposerBlockNodeProps {
  block: ComposerBlock
  depth: number
  onUpdateBlock: (id: string, patch: Partial<ComposerBlock>) => void
  onDeleteBlock: (block: ComposerBlock) => void
  onNavigateToSource: (block: ComposerBlock) => void
}

const TYPE_ICON: Record<string, string> = {
  section: 'article',
  subsection: 'segment',
  paragraph: 'notes',
  figure: 'image',
  table: 'table_chart',
}

const INDENT_PX = 16

function hasStatus(
  block: ComposerBlock
): block is ComposerBlock & { syncStatus: ComposerSyncStatus } {
  return 'syncStatus' in block
}

function getDisplayText(block: ComposerBlock): string {
  if (block.type === 'section' || block.type === 'subsection') {
    return block.title || 'Untitled Section'
  }
  if (block.type === 'paragraph') {
    return block.summary.text || ''
  }
  if (block.type === 'figure' || block.type === 'table') {
    return block.caption || block.summary.text || ''
  }
  return ''
}

function getEditableValue(block: ComposerBlock): string {
  if (block.type === 'section' || block.type === 'subsection') {
    return block.title || ''
  }
  if (block.type === 'paragraph') {
    return block.summary.text || ''
  }
  if (block.type === 'figure' || block.type === 'table') {
    return block.caption || ''
  }
  return ''
}

function getBlockDisplayStatus(
  block: ComposerBlock & { syncStatus: ComposerSyncStatus }
) {
  if (block.summary.status === 'generating') {
    return 'generating'
  }

  if (block.summary.status === 'error' || block.summary.errorTarget) {
    return 'error'
  }

  return block.syncStatus
}

export const ComposerBlockNode: React.FC<ComposerBlockNodeProps> = ({
  block,
  depth,
  onUpdateBlock,
  onDeleteBlock,
  onNavigateToSource,
}) => {
  const { t } = useTranslation()
  const [editing, setEditing] = useState(false)
  const [draftValue, setDraftValue] = useState('')
  const textInputRef = useRef<HTMLInputElement>(null)
  const paragraphInputRef = useRef<HTMLTextAreaElement>(null)
  const isSection = block.type === 'section' || block.type === 'subsection'
  const isCaptionBlock = block.type === 'figure' || block.type === 'table'
  const showStatus = hasStatus(block)
  const displayText = getDisplayText(block)
  const icon = TYPE_ICON[block.type] || 'notes'
  const canEditInline = isSection || isCaptionBlock || block.type === 'paragraph'
  const canDelete = block.type !== 'document' && !isSection

  useEffect(() => {
    if (!editing) {
      setDraftValue(getEditableValue(block))
    }
  }, [block, editing])

  const handleDoubleClick = useCallback(() => {
    if (!canEditInline) return
    setDraftValue(getEditableValue(block))
    setEditing(true)
    requestAnimationFrame(() => {
      if (isSection || isCaptionBlock) {
        textInputRef.current?.focus()
        textInputRef.current?.select()
        return
      }
      paragraphInputRef.current?.focus()
      const length = paragraphInputRef.current?.value.length ?? 0
      paragraphInputRef.current?.setSelectionRange(length, length)
    })
  }, [block, canEditInline, isSection])

  const commitEdit = useCallback(() => {
    setEditing(false)
    const nextValue = draftValue.trim()
    if (!nextValue) return

    if (
      (block.type === 'section' || block.type === 'subsection') &&
      nextValue !== (block.title || '')
    ) {
      onUpdateBlock(block.id, { title: nextValue })
      return
    }

    if (block.type === 'paragraph' && nextValue !== block.summary.text) {
      onUpdateBlock(block.id, {
        summary: {
          ...block.summary,
          text: nextValue,
          hasRecord: true,
        },
      } as Partial<ComposerBlock>)
      return
    }

    if (
      (block.type === 'figure' || block.type === 'table') &&
      nextValue !== (block.caption || '')
    ) {
      onUpdateBlock(block.id, { caption: nextValue })
    }
  }, [block, draftValue, onUpdateBlock])

  const cancelEdit = useCallback(() => {
    setDraftValue(getEditableValue(block))
    setEditing(false)
  }, [block])

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        cancelEdit()
        return
      }

      if ((isSection || isCaptionBlock) && e.key === 'Enter') {
        e.preventDefault()
        commitEdit()
        return
      }

      if (
        block.type === 'paragraph' &&
        e.key === 'Enter' &&
        (e.metaKey || e.ctrlKey)
      ) {
        e.preventDefault()
        commitEdit()
      }
    },
    [block.type, cancelEdit, commitEdit, isCaptionBlock, isSection]
  )

  const handleSourceClick = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation()
      onNavigateToSource(block)
    },
    [block, onNavigateToSource]
  )

  const handleDeleteClick = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation()
      onDeleteBlock(block)
    },
    [block, onDeleteBlock]
  )

  return (
    <div
      className={classnames('composer-block-node', {
        'composer-block-node--section': isSection,
        'composer-block-node--leaf': !isSection,
        'composer-block-node--editing': editing,
      })}
      style={{ paddingLeft: `${depth * INDENT_PX + 8}px` }}
    >
      {/* Status icon or type icon */}
      <span className="composer-block-node__icon">
        {showStatus ? (
          <SchemaPanelStatusIcon status={getBlockDisplayStatus(block)} size={14} />
        ) : (
          <MaterialIcon type={icon} className="composer-block-node__type-icon" />
        )}
      </span>

      {editing ? (
        isSection || isCaptionBlock ? (
          <input
            ref={textInputRef}
            type="text"
            className={classnames(
              'composer-block-node__input',
              {
                'composer-block-node__input--section': isSection,
              }
            )}
            value={draftValue}
            onChange={event => setDraftValue(event.target.value)}
            onBlur={commitEdit}
            onKeyDown={handleKeyDown}
          />
        ) : (
          <textarea
            ref={paragraphInputRef}
            className="composer-block-node__textarea"
            value={draftValue}
            rows={Math.min(8, Math.max(3, draftValue.split('\n').length))}
            onChange={event => setDraftValue(event.target.value)}
            onBlur={commitEdit}
            onKeyDown={handleKeyDown}
          />
        )
      ) : (
        <div
          className={classnames('composer-block-node__text', {
            'composer-block-node__text--section': isSection,
            'composer-block-node__text--empty': !displayText,
          })}
          onDoubleClick={handleDoubleClick}
        >
          {displayText || t('composer_block_empty')}
        </div>
      )}

      {canDelete && (
        <button
          type="button"
          className="composer-block-node__source-link"
          onClick={handleDeleteClick}
          title={t('delete')}
        >
          <MaterialIcon type="delete" />
        </button>
      )}

      {/* Source link button */}
      {block.sourceLinks.length > 0 && (
        <button
          type="button"
          className="composer-block-node__source-link"
          onClick={handleSourceClick}
          title={t('composer_go_to_source')}
        >
          <MaterialIcon type="open_in_new" />
        </button>
      )}
    </div>
  )
}

export default React.memo(ComposerBlockNode)
