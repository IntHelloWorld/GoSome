import React, { useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import MaterialIcon from '@/shared/components/material-icon'
import { useEditorManagerContext } from '@/features/ide-react/context/editor-manager-context'
import { useEditorPropertiesContext } from '@/features/ide-react/context/editor-properties-context'
import useSchemaPanelLayout from '@/features/schema-panel/hooks/use-schema-panel-layout'
import { useSchemaPanelView } from '@/features/schema-panel/context/schema-panel-view-context'
import { ComposerBlockDragLayer } from './composer-block-drag-layer'
import { ComposerBlockNode } from './composer-block-node'
import type { ComposerBlock, ComposerDocument } from '../types/composer'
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
}

const STAT_ITEMS = [
  { key: 'synced', icon: 'check_circle', field: 'synced' as const },
  { key: 'text-unsynced', icon: 'arrow_back', field: 'textUnsynced' as const },
  { key: 'summary-unsynced', icon: 'arrow_forward', field: 'summaryUnsynced' as const },
  { key: 'empty', icon: 'radio_button_unchecked', field: 'empty' as const },
  { key: 'generating', icon: 'sync', field: 'generating' as const },
  { key: 'error', icon: 'error', field: 'errored' as const },
] as const

export const ComposerBlockStats: React.FC<{ stats: BlockStats }> = ({
  stats,
}) => {
  const { t } = useTranslation()

  return (
    <div className="composer-block-tree__stats">
      {STAT_ITEMS.map(({ key, icon, field }) => (
        <div
          key={key}
          className={`composer-block-tree__stat composer-block-tree__stat--${key}${stats[field] === 0 ? ' composer-block-tree__stat--zero' : ''}`}
          title={t(`schema_panel_status_${key}`)}
        >
          <MaterialIcon
            type={icon}
            className={`composer-block-tree__stat-icon${key === 'generating' && stats[field] > 0 ? ' fa-spin' : ''}`}
          />
          <span className="composer-block-tree__stat-count">{stats[field]}</span>
        </div>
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

      if (block.type === 'file' && block.docId) {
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
    getIsPendingMoveBlock,
    handleDragStart,
    handleDragEnter,
    handleDragOver,
    handleDrop,
    handleRootDragOver,
    handleRootDrop,
  } = useComposerBlockDragDrop({
    document: composerDocument,
    moveDisabled,
    onMoveBlocked,
    onMoveBlock,
  })

  const renderChildren = useCallback(
    (parentId: string, depth: number) => {
      const children = getOrderedChildren(parentId)
      return children.map(child => {
        const dropIndicator =
          dragState?.targetBlockId === child.id ? dragState.slot : null

        return (
          <React.Fragment key={child.id}>
            <ComposerBlockNode
              block={child}
              depth={depth}
              canDrag={canDragBlock(composerDocument, child)}
              isDragSource={dragState?.blockId === child.id}
              isDropPendingSource={getIsPendingMoveBlock(child)}
              isDragActive={Boolean(dragState)}
              dropIndicator={dropIndicator}
              onUpdateBlock={onUpdateBlock}
              onDeleteBlock={onDeleteBlock}
              onNavigateToSource={handleNavigateToSource}
              onDragStart={handleDragStart}
              onDragEnter={handleDragEnter}
              onDragOver={handleDragOver}
              onDrop={handleDrop}
            />
            {child.childIds.length > 0 && renderChildren(child.id, depth + 1)}
          </React.Fragment>
        )
      })
    },
    [
      dragState,
      composerDocument,
      getIsPendingMoveBlock,
      getOrderedChildren,
      handleDragEnter,
      handleDragOver,
      handleDragStart,
      handleDrop,
      handleNavigateToSource,
      onDeleteBlock,
      onUpdateBlock,
    ]
  )

  return (
    <div
      className={`composer-block-tree${dragState ? ' composer-block-tree--drag-active' : ''}`}
    >
      <ComposerBlockDragLayer
        block={draggedBlock}
        initialCursor={dragState?.initialCursor ?? null}
      />
      <div className="composer-block-tree__scroll">
        <div
          className={`composer-block-tree__root-drop-zone${
            dragState?.targetBlockId === composerDocument.rootId &&
            dragState.slot === 'first-child'
              ? ' composer-block-tree__root-drop-zone--active'
              : ''
          }`}
          onDragEnter={handleRootDragOver}
          onDragOver={handleRootDragOver}
          onDrop={handleRootDrop}
        />
        {renderChildren(composerDocument.rootId, 0)}
      </div>
    </div>
  )
}

export default React.memo(ComposerBlockTree)
