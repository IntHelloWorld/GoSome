import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react'
import classnames from 'classnames'
import { useTranslation } from 'react-i18next'
import MaterialIcon from '@/shared/components/material-icon'
import SchemaPanelStatusIcon from '@/features/schema-panel/components/schema-panel-status-icon'
import { useComposerOverviewSync } from '@/features/schema-panel/context/composer-overview-sync-context'
import { getComposerOverviewBlockTargetId } from '@/features/schema-panel/utils/composer-overview-sync'
import { useFigurePreviewOpener } from '@/features/schema-panel/hooks/use-figure-preview-opener'
import {
  COMPOSER_BLOCK_TYPE,
  isComposerCaptionBlock,
  isComposerFileBlock,
  isComposerRootBlock,
  isComposerSectionBlock,
  type ComposerBlock,
  type ComposerSyncStatus,
} from '../types/composer'
import type { ComposerBlockMoveSlot } from '../utils/composer-block-move'
import { getComposerBlockIcon } from '../utils/composer-block-icons'

interface ComposerBlockNodeProps {
  block: ComposerBlock
  depth: number
  canDrag: boolean
  isDragSource: boolean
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

const INDENT_PX = 16
const AUTOSAVE_DELAY_MS = 800

function hasStatus(
  block: ComposerBlock
): block is ComposerBlock & { syncStatus: ComposerSyncStatus } {
  return 'syncStatus' in block
}

function getDisplayText(block: ComposerBlock): string {
  if (isComposerFileBlock(block)) {
    return block.title || block.content || 'Untitled File'
  }
  if (isComposerSectionBlock(block)) {
    return block.title || 'Untitled Section'
  }
  if (block.type === COMPOSER_BLOCK_TYPE.PARAGRAPH) {
    return block.summary.text || ''
  }
  if (isComposerCaptionBlock(block)) {
    return block.caption || block.summary.text || ''
  }
  return ''
}

function getEditableValue(block: ComposerBlock): string {
  if (isComposerFileBlock(block)) {
    return ''
  }
  if (isComposerSectionBlock(block)) {
    return block.title || ''
  }
  if (block.type === COMPOSER_BLOCK_TYPE.PARAGRAPH) {
    return block.summary.text || ''
  }
  if (isComposerCaptionBlock(block)) {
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
  const openFigurePreview = useFigurePreviewOpener()
  const isFile = isComposerFileBlock(block)
  const isSection = isComposerSectionBlock(block)
  const isCaptionBlock = isComposerCaptionBlock(block)
  const showStatus = hasStatus(block)
  const displayText = getDisplayText(block)
  const icon = getComposerBlockIcon(block.type)
  const canEditInline =
    isSection || isCaptionBlock || block.type === COMPOSER_BLOCK_TYPE.PARAGRAPH
  const showDragHandle = canDrag
  const dragHandleTitle = t('drag')
  const canDelete = !isComposerRootBlock(block) && !isFile
  const canNavigateToSource = Boolean(
    block.docId && (isFile || block.sourceLinks.length > 0)
  )
  const figurePreviewPath =
    block.type === COMPOSER_BLOCK_TYPE.FIGURE
      ? block.imagePaths?.[0]
      : undefined
  const syncTargetId = getComposerOverviewBlockTargetId(block)

  useEffect(() => {
    if (!isFocused) {
      setDraftValue(getEditableValue(block))
    }
  }, [block, isFocused])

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
      isComposerSectionBlock(block) &&
      nextValue !== (block.title || '')
    ) {
      onUpdateBlock(block.id, { title: nextValue })
      return
    }

    if (
      block.type === COMPOSER_BLOCK_TYPE.PARAGRAPH &&
      nextValue !== block.summary.text
    ) {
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
      isComposerCaptionBlock(block) &&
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
        block.type === COMPOSER_BLOCK_TYPE.PARAGRAPH &&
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

  const handlePreviewClick = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation()
      if (figurePreviewPath) {
        openFigurePreview(figurePreviewPath)
      }
    },
    [figurePreviewPath, openFigurePreview]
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
          draggable={!isFocused && canDrag}
          className="composer-block-node__drag-handle"
          title={dragHandleTitle}
          onDragStart={event => onDragStart(block, event)}
          onClick={handleDragHandleClick}
        >
          <MaterialIcon type="drag_indicator" />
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

      {figurePreviewPath && (
        <button
          type="button"
          className="composer-block-node__source-link"
          onClick={handlePreviewClick}
          title={t('preview')}
          aria-label={t('preview')}
        >
          <MaterialIcon type="visibility" />
        </button>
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
