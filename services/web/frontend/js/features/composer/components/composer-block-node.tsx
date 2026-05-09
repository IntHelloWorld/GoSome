import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import classnames from 'classnames'
import { useTranslation } from 'react-i18next'
import MaterialIcon from '@/shared/components/material-icon'
import SchemaPanelStatusIcon from '@/features/schema-panel/components/schema-panel-status-icon'
import { useComposerOverviewSync } from '@/features/schema-panel/context/composer-overview-sync-context'
import { getComposerOverviewBlockTargetId } from '@/features/schema-panel/utils/composer-overview-sync'
import type { ComposerBlock, ComposerSyncStatus } from '../types/composer'
import type { ComposerBlockMoveSlot } from '../utils/composer-block-move'

interface ComposerBlockNodeProps {
  block: ComposerBlock
  depth: number
  canDrag: boolean
  isDragSource: boolean
  isDropPendingSource?: boolean
  isDragActive: boolean
  dropIndicator: ComposerBlockMoveSlot | null
  onUpdateBlock: (id: string, patch: Partial<ComposerBlock>) => void
  onDeleteBlock: (block: ComposerBlock) => void
  onNavigateToSource: (block: ComposerBlock) => void
  onDragStart: (block: ComposerBlock, event: React.DragEvent<HTMLButtonElement>) => void
  onDragEnter: (block: ComposerBlock, event: React.DragEvent<HTMLDivElement>) => void
  onDragOver: (block: ComposerBlock, event: React.DragEvent<HTMLDivElement>) => void
  onDrop: (block: ComposerBlock, event: React.DragEvent<HTMLDivElement>) => void
}

const TYPE_ICON: Record<string, string> = {
  file: 'description',
  section: 'article',
  subsection: 'segment',
  subsubsection: 'subject',
  paragraph: 'notes',
  figure: 'image',
  table: 'table_chart',
}

const INDENT_PX = 16
const AUTOSAVE_DELAY_MS = 800

function hasStatus(
  block: ComposerBlock
): block is ComposerBlock & { syncStatus: ComposerSyncStatus } {
  return 'syncStatus' in block
}

function getDisplayText(block: ComposerBlock): string {
  if (block.type === 'file') {
    return block.title || block.content || 'Untitled File'
  }
  if (
    block.type === 'section' ||
    block.type === 'subsection' ||
    block.type === 'subsubsection'
  ) {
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
  if (block.type === 'file') {
    return ''
  }
  if (
    block.type === 'section' ||
    block.type === 'subsection' ||
    block.type === 'subsubsection'
  ) {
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
  canDrag,
  isDragSource,
  isDropPendingSource = false,
  isDragActive,
  dropIndicator,
  onUpdateBlock,
  onDeleteBlock,
  onNavigateToSource,
  onDragStart,
  onDragEnter,
  onDragOver,
  onDrop,
}) => {
  const { t } = useTranslation()
  const [isFocused, setIsFocused] = useState(false)
  const [draftValue, setDraftValue] = useState('')
  const textInputRef = useRef<HTMLInputElement>(null)
  const paragraphInputRef = useRef<HTMLTextAreaElement>(null)
  const autosaveTimerRef = useRef<number | null>(null)
  const { activeTargetId, setActiveTargetId, focusRequest } =
    useComposerOverviewSync()
  const isFile = block.type === 'file'
  const isSection =
    block.type === 'section' ||
    block.type === 'subsection' ||
    block.type === 'subsubsection'
  const isCaptionBlock = block.type === 'figure' || block.type === 'table'
  const showStatus = hasStatus(block)
  const displayText = getDisplayText(block)
  const icon = TYPE_ICON[block.type] || 'notes'
  const canEditInline = isSection || isCaptionBlock || block.type === 'paragraph'
  const showDragHandle = canDrag
  const dragHandleTitle = isDropPendingSource
    ? t('processing')
    : t('drag')
  const canDelete = block.type !== 'document' && block.type !== 'file'
  const canNavigateToSource = Boolean(
    block.docId && (block.type === 'file' || block.sourceLinks.length > 0)
  )
  const syncTargetId = getComposerOverviewBlockTargetId(block)

  useEffect(() => {
    if (!isFocused) {
      setDraftValue(getEditableValue(block))
    }
  }, [block, isFocused])

  useLayoutEffect(() => {
    if (block.type !== 'paragraph') {
      return
    }

    const textarea = paragraphInputRef.current
    if (!textarea) {
      return
    }

    textarea.style.height = '0px'
    textarea.style.height = `${textarea.scrollHeight}px`
  }, [block.type, draftValue])

  useEffect(() => {
    if (!isFocused || !syncTargetId || activeTargetId === syncTargetId) {
      return
    }

    setActiveTargetId(syncTargetId)
  }, [activeTargetId, isFocused, setActiveTargetId, syncTargetId])

  const persistDraft = useCallback(() => {
    const nextValue = draftValue.trim()
    if (!nextValue) return

    if (
      (block.type === 'section' ||
        block.type === 'subsection' ||
        block.type === 'subsubsection') &&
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

  useEffect(() => {
    if (!isFocused || !canEditInline) {
      return
    }

    const nextValue = draftValue.trim()
    const currentValue = getEditableValue(block).trim()

    if (!nextValue || nextValue === currentValue) {
      return
    }

    autosaveTimerRef.current = window.setTimeout(() => {
      autosaveTimerRef.current = null
      persistDraft()
    }, AUTOSAVE_DELAY_MS)

    return () => {
      if (autosaveTimerRef.current !== null) {
        window.clearTimeout(autosaveTimerRef.current)
        autosaveTimerRef.current = null
      }
    }
  }, [block, canEditInline, draftValue, isFocused, persistDraft])

  const cancelEdit = useCallback(() => {
    if (autosaveTimerRef.current !== null) {
      window.clearTimeout(autosaveTimerRef.current)
      autosaveTimerRef.current = null
    }
    setDraftValue(getEditableValue(block))
    setIsFocused(false)
  }, [block])

  const flushPendingSave = useCallback(() => {
    if (autosaveTimerRef.current !== null) {
      window.clearTimeout(autosaveTimerRef.current)
      autosaveTimerRef.current = null
    }

    persistDraft()
  }, [persistDraft])

  useEffect(() => {
    return () => {
      if (autosaveTimerRef.current !== null) {
        window.clearTimeout(autosaveTimerRef.current)
      }
    }
  }, [])

  useEffect(() => {
    if (!syncTargetId || focusRequest?.targetId !== syncTargetId) {
      return
    }

    const input =
      isSection || isCaptionBlock ? textInputRef.current : paragraphInputRef.current

    if (!input) {
      return
    }

    input.scrollIntoView({ block: 'nearest' })
    input.focus()

    const length = input.value.length
    input.setSelectionRange(length, length)
    setActiveTargetId(syncTargetId)
  }, [
    focusRequest,
    isCaptionBlock,
    isSection,
    setActiveTargetId,
    syncTargetId,
  ])

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        cancelEdit()
        e.currentTarget.blur()
        return
      }

      if ((isSection || isCaptionBlock) && e.key === 'Enter') {
        e.preventDefault()
        flushPendingSave()
        return
      }

      if (
        block.type === 'paragraph' &&
        e.key === 'Enter' &&
        (e.metaKey || e.ctrlKey)
      ) {
        e.preventDefault()
        flushPendingSave()
      }
    },
    [block.type, cancelEdit, flushPendingSave, isCaptionBlock, isSection]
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

  const handleDragHandleClick = useCallback((e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
  }, [])
  const visualDepth =
    isSection && typeof block.sectionLevel === 'number'
      ? Math.max(depth, Math.max(1, block.sectionLevel - 2))
      : depth
  const indentGuides = Array.from({ length: visualDepth }, (_, index) => index)

  return (
    <div
      className={classnames('composer-block-node', {
        'composer-block-node--file': isFile,
        'composer-block-node--section': isSection,
        'composer-block-node--leaf': !isSection && !isFile,
        'composer-block-node--editing': isFocused,
        'composer-block-node--dragging': isDragSource,
        'composer-block-node--drop-pending-source': isDropPendingSource,
        'composer-block-node--drag-active': isDragActive,
        'composer-block-node--drop-after-sibling':
          dropIndicator === 'after-sibling',
        'composer-block-node--drop-first-child': dropIndicator === 'first-child',
      })}
      style={
        {
          paddingLeft: `${visualDepth * INDENT_PX + 8}px`,
          '--composer-drop-line-left': `${visualDepth * INDENT_PX + 8}px`,
          '--composer-drop-child-line-left': `${(visualDepth + 1) * INDENT_PX + 8}px`,
        } as React.CSSProperties
      }
      onDragEnter={event => onDragEnter(block, event)}
      onDragOver={event => onDragOver(block, event)}
      onDrop={event => onDrop(block, event)}
    >
      {indentGuides.length > 0 && (
        <span className="composer-block-node__indent-guides" aria-hidden="true">
          {indentGuides.map(index => (
            <span
              key={index}
              className="composer-block-node__indent-guide"
              style={
                {
                  left: `${index * INDENT_PX + INDENT_PX}px`,
                } as React.CSSProperties
              }
            />
          ))}
        </span>
      )}

      {showDragHandle && (
        <button
          type="button"
          draggable={!isFocused && canDrag && !isDropPendingSource}
          className="composer-block-node__drag-handle"
          title={dragHandleTitle}
          onDragStart={event => onDragStart(block, event)}
          onClick={handleDragHandleClick}
          aria-busy={isDropPendingSource || undefined}
        >
          <MaterialIcon
            type={isDropPendingSource ? 'sync' : 'drag_indicator'}
            className={
              isDropPendingSource
                ? 'composer-block-node__processing-icon fa-spin'
                : undefined
            }
          />
        </button>
      )}

      <span className="composer-block-node__icon">
        <MaterialIcon type={icon} className="composer-block-node__type-icon" />
      </span>
      {showStatus && (
        <span className="composer-block-node__status-icon">
          <SchemaPanelStatusIcon
            status={getBlockDisplayStatus(block)}
            size={13}
          />
        </span>
      )}

      {canEditInline ? (
        isSection || isCaptionBlock ? (
          <input
            ref={textInputRef}
            type="text"
            className={classnames('composer-block-node__input', {
              'composer-block-node__input--section': isSection,
              'composer-block-node__input--caption': isCaptionBlock,
            })}
            value={draftValue}
            onChange={event => setDraftValue(event.target.value)}
            onFocus={() => setIsFocused(true)}
            onBlur={() => {
              setIsFocused(false)
              flushPendingSave()
            }}
            onKeyDown={handleKeyDown}
            placeholder={t('composer_block_empty')}
          />
        ) : (
          <textarea
            ref={paragraphInputRef}
            className="composer-block-node__textarea"
            value={draftValue}
            rows={1}
            onChange={event => setDraftValue(event.target.value)}
            onFocus={() => setIsFocused(true)}
            onBlur={() => {
              setIsFocused(false)
              flushPendingSave()
            }}
            onKeyDown={handleKeyDown}
            placeholder={t('composer_block_empty')}
          />
        )
      ) : (
        <div
          className={classnames('composer-block-node__text', {
            'composer-block-node__text--file': isFile,
            'composer-block-node__text--section': isSection,
            'composer-block-node__text--empty': !displayText,
          })}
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

      {canNavigateToSource && (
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
