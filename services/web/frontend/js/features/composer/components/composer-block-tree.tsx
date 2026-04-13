import React, { useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import MaterialIcon from '@/shared/components/material-icon'
import { useEditorManagerContext } from '@/features/ide-react/context/editor-manager-context'
import { ComposerBlockNode } from './composer-block-node'
import type { ComposerBlock, ComposerDocument } from '../types/composer'
import type { BlockStats } from '../hooks/use-composer-document-state'

interface ComposerBlockTreeProps {
  document: ComposerDocument
  stats: BlockStats
  getOrderedChildren: (blockId: string) => ComposerBlock[]
  onUpdateBlock: (id: string, patch: Partial<ComposerBlock>) => void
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

export const ComposerBlockTree: React.FC<ComposerBlockTreeProps> = ({
  document,
  stats,
  getOrderedChildren,
  onUpdateBlock,
  onDeleteBlock,
}) => {
  const { t } = useTranslation()
  const { openDocWithId } = useEditorManagerContext()

  const handleNavigateToSource = useCallback(
    (block: ComposerBlock) => {
      const link = block.sourceLinks[0]
      if (!link) return
      openDocWithId(link.docId, {
        gotoOffset: link.from ?? 0,
        keepCurrentView: true,
      })
    },
    [openDocWithId]
  )

  const renderChildren = useCallback(
    (parentId: string, depth: number) => {
      const children = getOrderedChildren(parentId)
      return children.map(child => (
        <React.Fragment key={child.id}>
          <ComposerBlockNode
            block={child}
            depth={depth}
            onUpdateBlock={onUpdateBlock}
            onDeleteBlock={onDeleteBlock}
            onNavigateToSource={handleNavigateToSource}
          />
          {child.childIds.length > 0 && renderChildren(child.id, depth + 1)}
        </React.Fragment>
      ))
    },
    [getOrderedChildren, onDeleteBlock, onUpdateBlock, handleNavigateToSource]
  )

  return (
    <div className="composer-block-tree">
      {/* Stats bar */}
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
            <span className="composer-block-tree__stat-count">
              {stats[field]}
            </span>
          </div>
        ))}
      </div>

      {/* Scrollable block tree */}
      <div className="composer-block-tree__scroll">
        {renderChildren(document.rootId, 0)}
      </div>
    </div>
  )
}

export default React.memo(ComposerBlockTree)
