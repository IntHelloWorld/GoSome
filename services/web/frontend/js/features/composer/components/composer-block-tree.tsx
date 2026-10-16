import React, { useCallback } from 'react'
import classnames from 'classnames'
import { useTranslation } from 'react-i18next'
import AppIcon from '@/shared/components/app-icon'
import { Badge } from '@/shared/components/ui/badge'
import { useEditorManagerContext } from '@/features/ide-react/context/editor-manager-context'
import { useEditorPropertiesContext } from '@/features/ide-react/context/editor-properties-context'
import useSchemaPanelLayout from '@/features/schema-panel/hooks/use-schema-panel-layout'
import { useSchemaPanelView } from '@/features/schema-panel/context/schema-panel-view-context'
import { ComposerBlockDragLayer } from './composer-block-drag-layer'
import {
  ComposerBlockNode,
  type ComposerInsertBlockPayload,
  type ComposerInsertBlockType,
} from './composer-block-node'
import {
  isComposerFileBlock,
  type ComposerBlock,
  type ComposerDocument,
} from '../types/composer'
import type { BlockStats } from '../hooks/use-composer-document-state'
import { useComposerBlockDragDrop } from '../hooks/use-composer-block-drag-drop'
import {
  canDragBlock,
  type ComposerBlockMoveSlot,
} from '../utils/composer-block-move'

interface ComposerBlockTreeProps {
  document: ComposerDocument
  getOrderedChildren: (blockId: string) => ComposerBlock[]
  onUpdateBlock: (id: string, patch: Partial<ComposerBlock>) => void
  onMoveBlock: (
    draggedBlockId: string,
    targetBlockId: string,
    slot?: ComposerBlockMoveSlot
  ) => Promise<boolean>
  moveDisabled?: boolean
  onMoveBlocked?: () => void
  onDeleteBlock: (block: ComposerBlock) => void
  onDeleteIncludeWithFile: (block: ComposerBlock) => void
  onDeleteSectionHeader: (block: ComposerBlock) => void
  draftBlock?: ComposerBlock | null
  onInsertBlock: (
    targetBlock: ComposerBlock,
    position: 'before' | 'after',
    blockType: ComposerInsertBlockType,
    payload?: ComposerInsertBlockPayload
  ) => void
  onCommitDraftBlock: (id: string, patch: Partial<ComposerBlock>) => void
  onCancelDraftBlock: () => void
}

const STAT_ITEMS = [
  { key: 'synced', icon: 'check_circle', field: 'synced' as const },
  { key: 'summary-stale', icon: 'arrow_back', field: 'summaryStale' as const },
  { key: 'source-stale', icon: 'arrow_forward', field: 'sourceStale' as const },
  { key: 'empty', icon: 'radio_button_unchecked', field: 'empty' as const },
  { key: 'generating', icon: 'sync', field: 'generating' as const },
  { key: 'error', icon: 'error', field: 'errored' as const },
] as const

export const ComposerBlockStats: React.FC<{ stats: BlockStats }> = ({
  stats,
}) => {
  const { t } = useTranslation()

  return (
    <div className="composer-block-tree__stats" role="status">
      {STAT_ITEMS.map(({ key, icon, field }) => (
        <Badge
          key={key}
          variant="secondary"
          className={classnames(
            'composer-block-tree__stat tw:h-6 tw:rounded-md tw:border-0 tw:bg-transparent tw:px-1.5 tw:text-[11px] tw:font-normal',
            `composer-block-tree__stat--${key}`,
            {
              'composer-block-tree__stat--zero': stats[field] === 0,
              'tw:bg-interactive-hover': stats[field] > 0,
            }
          )}
          title={t(`schema_panel_status_${key}`)}
        >
          <AppIcon
            name={icon}
            className={`composer-block-tree__stat-icon${key === 'generating' && stats[field] > 0 ? ' app-icon-spin' : ''}`}
          />
          <span className="composer-block-tree__stat-label">
            {t(`schema_panel_status_${key}`)}
          </span>
          <span className="composer-block-tree__stat-count">
            {stats[field]}
          </span>
        </Badge>
      ))}
    </div>
  )
}

export const ComposerBlockTree: React.FC<ComposerBlockTreeProps> = ({
  document: composerDocument,
  getOrderedChildren,
  onUpdateBlock,
  onMoveBlock,
  moveDisabled = false,
  onMoveBlocked,
  onDeleteBlock,
  onDeleteIncludeWithFile,
  onDeleteSectionHeader,
  draftBlock = null,
  onInsertBlock,
  onCommitDraftBlock,
  onCancelDraftBlock,
}) => {
  const { openDocWithId } = useEditorManagerContext()
  const { setShowVisual } = useEditorPropertiesContext()
  const { openSchemaPanel } = useSchemaPanelLayout()
  const { setView: setSchemaPanelView } = useSchemaPanelView()

  const handleNavigateToSource = useCallback(
    (block: ComposerBlock) => {
      setShowVisual(false)
      openSchemaPanel()
      setSchemaPanelView('cur_file')

      const link = block.sourceLinks[0]
      if (link) {
        openDocWithId(link.docId, {
          gotoOffset: link.from ?? 0,
          keepCurrentView: true,
        })
        return
      }

      if (isComposerFileBlock(block) && block.docId) {
        openDocWithId(block.docId, {
          gotoOffset: 0,
          keepCurrentView: true,
        })
      }
    },
    [openDocWithId, openSchemaPanel, setSchemaPanelView, setShowVisual]
  )

  const {
    dragState,
    draggedBlock,
    handleDragStart,
    handleDragEnter,
    handleDragOver,
    handleDrop,
  } = useComposerBlockDragDrop({
    document: composerDocument,
    moveDisabled,
    onMoveBlocked,
    onMoveBlock,
  })

  const renderChildren = useCallback(
    (parentId: string, depth: number) => {
      const children = getOrderedChildren(parentId)
      const visibleChildren =
        draftBlock?.parentId === parentId
          ? [...children, draftBlock].sort(
              (left, right) => left.order - right.order
            )
          : children

      return visibleChildren.map(child => {
        const isDraft = draftBlock?.id === child.id
        const dropIndicator =
          !isDraft && dragState?.targetBlockId === child.id
            ? dragState.slot
            : null

        return (
          <React.Fragment key={child.id}>
            <ComposerBlockNode
              block={child}
              depth={depth}
              canDrag={!isDraft && canDragBlock(composerDocument, child)}
              isDragSource={dragState?.blockId === child.id}
              isDragActive={Boolean(dragState)}
              dropIndicator={dropIndicator}
              onUpdateBlock={isDraft ? onCommitDraftBlock : onUpdateBlock}
              onDeleteBlock={onDeleteBlock}
              onDeleteIncludeWithFile={onDeleteIncludeWithFile}
              onDeleteSectionHeader={onDeleteSectionHeader}
              onNavigateToSource={handleNavigateToSource}
              onInsertBlock={onInsertBlock}
              isDraft={isDraft}
              autoFocus={isDraft}
              onCancelDraft={isDraft ? onCancelDraftBlock : undefined}
              onDragStart={handleDragStart}
              onDragEnter={handleDragEnter}
              onDragOver={handleDragOver}
              onDrop={handleDrop}
            />
            {!isDraft &&
              child.childIds.length > 0 &&
              renderChildren(child.id, depth + 1)}
          </React.Fragment>
        )
      })
    },
    [
      dragState,
      draftBlock,
      composerDocument,
      getOrderedChildren,
      handleDragEnter,
      handleDragOver,
      handleDragStart,
      handleDrop,
      handleNavigateToSource,
      onCancelDraftBlock,
      onDeleteBlock,
      onDeleteIncludeWithFile,
      onDeleteSectionHeader,
      onInsertBlock,
      onCommitDraftBlock,
      onUpdateBlock,
    ]
  )

  return (
    <div
      className={classnames('composer-block-tree', {
        'composer-block-tree--drag-active': dragState,
        'composer-block-tree--syncing': moveDisabled,
      })}
    >
      <ComposerBlockDragLayer
        block={draggedBlock}
        initialCursor={dragState?.initialCursor ?? null}
      />
      <div className="composer-block-tree__scroll">
        {renderChildren(composerDocument.rootId, 0)}
      </div>
    </div>
  )
}

export default React.memo(ComposerBlockTree)
