import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react'
import classnames from 'classnames'
import { useTranslation } from 'react-i18next'
import AppIcon from '@/shared/components/app-icon'
import SchemaPanelStatusIcon from '@/features/schema-panel/components/schema-panel-status-icon'
import { FigureModalSource } from '@/features/source-editor/components/figure-modal/figure-modal-context'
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
import { TableInserterDropdown } from '@/features/source-editor/components/toolbar/table-inserter-dropdown'
import getMeta from '@/utils/meta'
import { usePermissionsContext } from '@/features/ide-react/context/permissions-context'

export type ComposerInsertBlockType =
  | typeof COMPOSER_BLOCK_TYPE.SECTION
  | typeof COMPOSER_BLOCK_TYPE.SUBSECTION
  | typeof COMPOSER_BLOCK_TYPE.SUBSUBSECTION
  | typeof COMPOSER_BLOCK_TYPE.PARAGRAPH
  | typeof COMPOSER_BLOCK_TYPE.FIGURE
  | typeof COMPOSER_BLOCK_TYPE.TABLE
  | 'include'
  | 'create-file'

export type ComposerInsertBlockPayload = {
  figureSource?: FigureModalSource
  table?: {
    columns: number
    rows: number
  }
}

interface ComposerBlockNodeProps {
  block: ComposerBlock
  depth: number
  canDrag: boolean
  isDragSource: boolean
  isDragActive: boolean
  dropIndicator: ComposerBlockMoveSlot | null
  onUpdateBlock: (id: string, patch: Partial<ComposerBlock>) => void
  onDeleteBlock: (block: ComposerBlock) => void
  onDeleteIncludeWithFile: (block: ComposerBlock) => void
  onDeleteSectionHeader: (block: ComposerBlock) => void
  onNavigateToSource: (block: ComposerBlock) => void
  onInsertBlock: (
    targetBlock: ComposerBlock,
    position: 'before' | 'after',
    blockType: ComposerInsertBlockType,
    payload?: ComposerInsertBlockPayload
  ) => void
  isDraft?: boolean
  autoFocus?: boolean
  onCancelDraft?: () => void
  onDragStart: (block: ComposerBlock, event: React.DragEvent<HTMLButtonElement>) => void
  onDragEnter: (block: ComposerBlock, event: React.DragEvent<HTMLDivElement>) => void
  onDragOver: (block: ComposerBlock, event: React.DragEvent<HTMLDivElement>) => void
  onDrop: (block: ComposerBlock, event: React.DragEvent<HTMLDivElement>) => void
}

const INDENT_PX = 16
const AUTOSAVE_DELAY_MS = 800
const INSERT_MENU_ESTIMATED_HEIGHT = 154
const INSERT_MENU_GAP_PX = 8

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
  onDeleteIncludeWithFile,
  onDeleteSectionHeader,
  onNavigateToSource,
  onInsertBlock,
  isDraft = false,
  autoFocus = false,
  onCancelDraft,
  onDragStart,
  onDragEnter,
  onDragOver,
  onDrop,
}) => {
  const { t } = useTranslation()
  const { write } = usePermissionsContext()
  const [isFocused, setIsFocused] = useState(false)
  const [draftValue, setDraftValue] = useState('')
  const [insertMenu, setInsertMenu] = useState<'before' | 'after' | null>(null)
  const [insertMenuPlacement, setInsertMenuPlacement] = useState<
    'above' | 'below'
  >('below')
  const textInputRef = useRef<HTMLInputElement>(null)
  const paragraphInputRef = useRef<HTMLTextAreaElement>(null)
  const beforeInsertButtonRef = useRef<HTMLButtonElement>(null)
  const afterInsertButtonRef = useRef<HTMLButtonElement>(null)
  const autosaveTimerRef = useRef<number | null>(null)
  const { activeTargetId, setActiveTargetId, focusRequest } =
    useComposerOverviewSync()
  const openFigurePreview = useFigurePreviewOpener()
  const isFile = isComposerFileBlock(block)
  const isIncludeFile = isFile && block.identity.kind === 'include'
  const isSection = isComposerSectionBlock(block)
  const isCaptionBlock = isComposerCaptionBlock(block)
  const showStatus = !isDraft && hasStatus(block)
  const displayText = getDisplayText(block)
  const icon = getComposerBlockIcon(isIncludeFile ? 'include' : block.type)
  const canEditInline =
    isSection || isCaptionBlock || block.type === COMPOSER_BLOCK_TYPE.PARAGRAPH
  const showDragHandle = canDrag
  const dragHandleTitle = t('drag')
  const canDelete = !isDraft && !isComposerRootBlock(block)
  const canShowInsertControls = !isComposerRootBlock(block) && !isDraft
  const canNavigateToSource = Boolean(
    !isDraft && block.docId && (isFile || block.sourceLinks.length > 0)
  )
  const figurePreviewPath =
    block.type === COMPOSER_BLOCK_TYPE.FIGURE
      ? block.imagePaths?.[0]
      : undefined
  const syncTargetId = getComposerOverviewBlockTargetId(block)
  const {
    hasLinkedProjectFileFeature,
    hasLinkedProjectOutputFileFeature,
    hasLinkUrlFeature,
  } = getMeta('ol-ExposedSettings')
  const insertOptions: Array<{
    type: ComposerInsertBlockType
    label: string
  }> = [
    { type: COMPOSER_BLOCK_TYPE.SECTION, label: 'Section' },
    { type: COMPOSER_BLOCK_TYPE.SUBSECTION, label: 'Subsection' },
    { type: COMPOSER_BLOCK_TYPE.SUBSUBSECTION, label: 'Subsubsection' },
    { type: COMPOSER_BLOCK_TYPE.PARAGRAPH, label: 'Paragraph' },
    { type: 'include', label: 'Include' },
    ...(write
      ? [{ type: 'create-file' as const, label: t('composer_create_file') }]
      : []),
    { type: COMPOSER_BLOCK_TYPE.FIGURE, label: 'Figure' },
    { type: COMPOSER_BLOCK_TYPE.TABLE, label: 'Table' },
  ]
  const figureSourceOptions = [
    ...(write
      ? [
          {
            source: FigureModalSource.FILE_UPLOAD,
            label: t('upload_from_computer'),
            icon: 'upload',
          },
        ]
      : []),
    {
      source: FigureModalSource.FILE_TREE,
      label: t('from_project_files'),
      icon: 'inbox',
    },
    ...(write &&
    (hasLinkedProjectFileFeature || hasLinkedProjectOutputFileFeature)
      ? [
          {
            source: FigureModalSource.OTHER_PROJECT,
            label: t('from_another_project'),
            icon: 'folder_open',
          },
        ]
      : []),
    ...(write && hasLinkUrlFeature
      ? [
          {
            source: FigureModalSource.FROM_URL,
            label: t('from_url'),
            icon: 'public',
          },
        ]
      : []),
  ]

  useEffect(() => {
    if (!isFocused) {
      setDraftValue(getEditableValue(block))
    }
  }, [block, isFocused])

  useEffect(() => {
    if (!autoFocus) {
      return
    }

    const input =
      isSection || isCaptionBlock ? textInputRef.current : paragraphInputRef.current

    if (!input) {
      return
    }

    input.focus()
    input.setSelectionRange(0, input.value.length)
    setIsFocused(true)
  }, [autoFocus, isCaptionBlock, isSection])

  useEffect(() => {
    if (!isFocused || !syncTargetId || activeTargetId === syncTargetId) {
      return
    }

    setActiveTargetId(syncTargetId)
  }, [activeTargetId, isFocused, setActiveTargetId, syncTargetId])

  const persistDraft = useCallback(() => {
    const nextValue = draftValue.trim()
    if (isDraft) {
      if (!nextValue) {
        onCancelDraft?.()
        return
      }

      if (isComposerSectionBlock(block)) {
        onUpdateBlock(block.id, { title: nextValue })
        return
      }

      if (block.type === COMPOSER_BLOCK_TYPE.PARAGRAPH) {
        onUpdateBlock(block.id, {
          summary: {
            ...block.summary,
            text: nextValue,
            hasRecord: true,
          },
        } as Partial<ComposerBlock>)
      }
      return
    }

    if (
      isComposerSectionBlock(block) &&
      nextValue &&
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
          hasRecord: Boolean(nextValue),
        },
      } as Partial<ComposerBlock>)
      return
    }

    if (
      isComposerCaptionBlock(block) &&
      nextValue &&
      nextValue !== (block.caption || '')
    ) {
      onUpdateBlock(block.id, { caption: nextValue })
    }
  }, [block, draftValue, isDraft, onCancelDraft, onUpdateBlock])

  useEffect(() => {
    if (isDraft || !isFocused || !canEditInline) {
      return
    }

    const nextValue = draftValue.trim()
    const currentValue = getEditableValue(block).trim()

    if (
      nextValue === currentValue ||
      (!nextValue && block.type !== COMPOSER_BLOCK_TYPE.PARAGRAPH)
    ) {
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
  }, [block, canEditInline, draftValue, isDraft, isFocused, persistDraft])

  const cancelEdit = useCallback(() => {
    if (autosaveTimerRef.current !== null) {
      window.clearTimeout(autosaveTimerRef.current)
      autosaveTimerRef.current = null
    }
    if (isDraft) {
      onCancelDraft?.()
      return
    }
    setDraftValue(getEditableValue(block))
    setIsFocused(false)
  }, [block, isDraft, onCancelDraft])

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

  const closeInsertMenu = useCallback(() => {
    const activeButton =
      insertMenu === 'before'
        ? beforeInsertButtonRef.current
        : insertMenu === 'after'
          ? afterInsertButtonRef.current
          : null

    activeButton?.blur()
    setInsertMenu(null)
  }, [insertMenu])

  const resolveInsertMenuPlacement = useCallback(
    (position: 'before' | 'after', button: HTMLElement) => {
      const buttonRect = button.getBoundingClientRect()
      const scrollContainer = button.closest('.composer-block-tree__scroll')
      const boundaryRect = scrollContainer?.getBoundingClientRect()
      const boundaryTop = boundaryRect?.top ?? 0
      const boundaryBottom = boundaryRect?.bottom ?? window.innerHeight
      const spaceAbove = buttonRect.top - boundaryTop
      const spaceBelow = boundaryBottom - buttonRect.bottom
      const preferredPlacement = position === 'before' ? 'below' : 'above'

      if (
        preferredPlacement === 'below' &&
        spaceBelow < INSERT_MENU_ESTIMATED_HEIGHT + INSERT_MENU_GAP_PX &&
        spaceAbove > spaceBelow
      ) {
        return 'above'
      }

      if (
        preferredPlacement === 'above' &&
        spaceAbove < INSERT_MENU_ESTIMATED_HEIGHT + INSERT_MENU_GAP_PX &&
        spaceBelow > spaceAbove
      ) {
        return 'below'
      }

      return preferredPlacement
    },
    []
  )

  useEffect(() => {
    if (!insertMenu) {
      return
    }

    const getActiveInsertButton = () =>
      insertMenu === 'before'
        ? beforeInsertButtonRef.current
        : afterInsertButtonRef.current

    const closeIfOutside = (target: EventTarget | null) => {
      const activeButton = getActiveInsertButton()
      if (target instanceof Node && activeButton?.contains(target)) {
        return
      }

      closeInsertMenu()
    }

    const handlePointerDown = (event: PointerEvent) => {
      closeIfOutside(event.target)
    }

    const handleFocusIn = (event: FocusEvent) => {
      closeIfOutside(event.target)
    }

    document.addEventListener('pointerdown', handlePointerDown, true)
    document.addEventListener('focusin', handleFocusIn, true)

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true)
      document.removeEventListener('focusin', handleFocusIn, true)
    }
  }, [closeInsertMenu, insertMenu])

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

  const handleDeleteSectionHeaderClick = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation()
      onDeleteSectionHeader(block)
    },
    [block, onDeleteSectionHeader]
  )

  const handleDeleteIncludeWithFileClick = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation()
      onDeleteIncludeWithFile(block)
    },
    [block, onDeleteIncludeWithFile]
  )

  const handleDragHandleClick = useCallback((e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
  }, [])

  const handleInsertPreviewClick = useCallback(
    (position: 'before' | 'after', e: React.MouseEvent) => {
      e.preventDefault()
      e.stopPropagation()
      const target = e.target
      if (
        e.detail !== 0 &&
        target instanceof Element &&
        !target.closest('.app-icon')
      ) {
        return
      }
      const button = e.currentTarget

      setInsertMenu(current => {
        if (current === position) {
          button.blur()
          return null
        }

        setInsertMenuPlacement(resolveInsertMenuPlacement(position, button))
        return position
      })
    },
    [resolveInsertMenuPlacement]
  )

  const handleInsertOptionClick = useCallback(
    (position: 'before' | 'after', blockType: ComposerInsertBlockType) => {
      if (
        blockType === COMPOSER_BLOCK_TYPE.FIGURE ||
        blockType === COMPOSER_BLOCK_TYPE.TABLE
      ) {
        return
      }

      closeInsertMenu()
      onInsertBlock(block, position, blockType)
    },
    [block, closeInsertMenu, onInsertBlock]
  )

  const handleFigureSourceSelected = useCallback(
    (
      position: 'before' | 'after',
      figureSource: FigureModalSource
    ) => {
      closeInsertMenu()
      onInsertBlock(block, position, COMPOSER_BLOCK_TYPE.FIGURE, {
        figureSource,
      })
    },
    [block, closeInsertMenu, onInsertBlock]
  )

  const handleTableSizeSelected = useCallback(
    (position: 'before' | 'after', columns: number, rows: number) => {
      closeInsertMenu()
      onInsertBlock(block, position, COMPOSER_BLOCK_TYPE.TABLE, {
        table: { columns, rows },
      })
    },
    [block, closeInsertMenu, onInsertBlock]
  )

  const handleInsertMouseLeave = useCallback((position: 'before' | 'after') => {
    setInsertMenu(current => {
      if (current !== position) {
        return current
      }

      const activeButton =
        position === 'before'
          ? beforeInsertButtonRef.current
          : afterInsertButtonRef.current
      activeButton?.blur()
      return null
    })
  }, [])

  const visualDepth =
    isSection && typeof block.sectionLevel === 'number'
      ? Math.max(depth, Math.max(1, block.sectionLevel - 2))
      : depth
  const indentGuides = Array.from({ length: visualDepth }, (_, index) => index)
  const renderInsertOptions = (position: 'before' | 'after') =>
    insertOptions.map(option => {
      const isFigure = option.type === COMPOSER_BLOCK_TYPE.FIGURE
      const isTable = option.type === COMPOSER_BLOCK_TYPE.TABLE

      return (
        <React.Fragment key={option.type}>
          <span
            role="button"
            tabIndex={0}
            className={classnames('composer-block-node__insert-option', {
              'composer-block-node__insert-option--submenu': isFigure || isTable,
            })}
            onClick={event => {
              event.preventDefault()
              event.stopPropagation()
              handleInsertOptionClick(position, option.type)
            }}
            onKeyDown={event => {
              if (event.key !== 'Enter' && event.key !== ' ') {
                return
              }
              event.preventDefault()
              event.stopPropagation()
              handleInsertOptionClick(position, option.type)
            }}
          >
            <AppIcon
              name={getComposerBlockIcon(option.type)}
              className="composer-block-node__insert-option-icon composer-block-node__type-icon"
            />
            <span>{option.label}</span>
            {isFigure && (
              <>
                <AppIcon
                  name="chevron_right"
                  className="composer-block-node__insert-option-chevron"
                />
                <span className="composer-block-node__figure-submenu">
                  {figureSourceOptions.map(sourceOption => (
                    <span
                      key={sourceOption.source}
                      role="button"
                      tabIndex={0}
                      className="composer-block-node__insert-option"
                      onClick={event => {
                        event.preventDefault()
                        event.stopPropagation()
                        handleFigureSourceSelected(
                          position,
                          sourceOption.source
                        )
                      }}
                      onKeyDown={event => {
                        if (event.key !== 'Enter' && event.key !== ' ') {
                          return
                        }
                        event.preventDefault()
                        event.stopPropagation()
                        handleFigureSourceSelected(
                          position,
                          sourceOption.source
                        )
                      }}
                    >
                      <AppIcon
                        name={sourceOption.icon}
                        className="composer-block-node__insert-option-icon composer-block-node__type-icon"
                      />
                      <span>{sourceOption.label}</span>
                    </span>
                  ))}
                </span>
              </>
            )}
            {isTable && (
              <>
                <AppIcon
                  name="chevron_right"
                  className="composer-block-node__insert-option-chevron"
                />
                <span
                  className="composer-block-node__table-picker"
                  onClick={event => event.stopPropagation()}
                  onMouseDown={event => event.stopPropagation()}
                >
                  <TableInserterDropdown
                    onSizeSelected={(columns, rows) =>
                      handleTableSizeSelected(position, columns, rows)
                    }
                  />
                </span>
              </>
            )}
          </span>
        </React.Fragment>
      )
    })

  return (
    <div
      className={classnames('composer-block-node', {
        'composer-block-node--file': isFile,
        'composer-block-node--section': isSection,
        'composer-block-node--leaf': !isSection && !isFile,
        'composer-block-node--editing': isFocused,
        'composer-block-node--dragging': isDragSource,
        'composer-block-node--drag-active': isDragActive,
        'composer-block-node--insert-menu-open': Boolean(insertMenu),
        'composer-block-node--drop-before-sibling':
          dropIndicator === 'before-sibling',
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
      {canShowInsertControls && (
        <>
          <button
            ref={beforeInsertButtonRef}
            type="button"
            className={classnames(
              'composer-block-node__insert',
              'composer-block-node__insert--before',
              {
                'composer-block-node__insert--active': insertMenu === 'before',
              }
            )}
            title={t('add')}
            aria-label={t('add')}
            onClick={event => handleInsertPreviewClick('before', event)}
            onMouseLeave={() => handleInsertMouseLeave('before')}
          >
            <AppIcon name="add" />
            {insertMenu === 'before' && (
              <span
                className={classnames(
                  'composer-block-node__insert-menu',
                  `composer-block-node__insert-menu--${insertMenuPlacement}`
                )}
              >
                {renderInsertOptions('before')}
              </span>
            )}
          </button>
          <button
            ref={afterInsertButtonRef}
            type="button"
            className={classnames(
              'composer-block-node__insert',
              'composer-block-node__insert--after',
              {
                'composer-block-node__insert--active': insertMenu === 'after',
              }
            )}
            title={t('add')}
            aria-label={t('add')}
            onClick={event => handleInsertPreviewClick('after', event)}
            onMouseLeave={() => handleInsertMouseLeave('after')}
          >
            <AppIcon name="add" />
            {insertMenu === 'after' && (
              <span
                className={classnames(
                  'composer-block-node__insert-menu',
                  `composer-block-node__insert-menu--${insertMenuPlacement}`
                )}
              >
                {renderInsertOptions('after')}
              </span>
            )}
          </button>
        </>
      )}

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
          <AppIcon name="drag_indicator" />
        </button>
      )}

      <span className="composer-block-node__icon">
        <AppIcon name={icon} className="composer-block-node__type-icon" />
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
          <AppIcon name="visibility" />
        </button>
      )}

      {canDelete && (
        <button
          type="button"
          className="composer-block-node__source-link"
          onClick={handleDeleteClick}
          title={
            isIncludeFile
              ? t('composer_delete_include_command')
              : isFile
                ? t('composer_delete_file')
              : t('delete')
          }
        >
          <AppIcon name="delete" />
        </button>
      )}

      {canDelete && isIncludeFile && (
        <button
          type="button"
          className="composer-block-node__source-link"
          onClick={handleDeleteIncludeWithFileClick}
          title={t('composer_delete_include_and_file')}
        >
          <AppIcon name="delete_forever" />
        </button>
      )}

      {canDelete && isSection && (
        <button
          type="button"
          className="composer-block-node__source-link"
          onClick={handleDeleteSectionHeaderClick}
          title={t('composer_delete_section_header')}
        >
          <AppIcon name="playlist_remove" />
        </button>
      )}

      {canNavigateToSource && (
        <button
          type="button"
          className="composer-block-node__source-link"
          onClick={handleSourceClick}
          title={t('composer_go_to_source')}
        >
          <AppIcon name="open_in_new" />
        </button>
      )}
    </div>
  )
}

export default React.memo(ComposerBlockNode)
