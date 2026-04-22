import { memo, useEffect, useRef, useState, type CSSProperties } from 'react'
import classnames from 'classnames'
import { StateEffect } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { useTranslation } from 'react-i18next'
import OLButton from '@/shared/components/ol/ol-button'
import OLNotification from '@/shared/components/ol/ol-notification'
import { FullSizeLoadingSpinner } from '@/shared/components/loading-spinner'
import { useCodeMirrorViewContext } from '@/features/source-editor/components/codemirror-context'
import { SchemaPanel } from '@/features/schema-panel/components/schema-panel'
import useSchemaPanelLayout from '@/features/schema-panel/hooks/use-schema-panel-layout'
import { useComposerOverviewSync } from '@/features/schema-panel/context/composer-overview-sync-context'
import { useProjectStructureContext } from '@/features/block-structure'
import { useProjectContext } from '@/shared/context/project-context'
import { useEditorOpenDocContext } from '@/features/ide-react/context/editor-open-doc-context'
import { useActiveEditorTheme } from '@/shared/hooks/use-active-editor-theme'
import { useRuntimeComposerDocument } from '../hooks/use-runtime-composer-document'
import { useComposerSourceSync } from '../hooks/use-composer-source-sync'
import type { ComposerBlock } from '../types/composer'
import { composerGeneratedSourceAnnotation } from '../utils/composer-editor-annotations'
import { composerThemeToCssVars, loadComposerTheme } from '../utils/composer-theme'
import { ComposerBlockStats, ComposerBlockTree } from './composer-block-tree'

function ComposerEditor() {
  const { t } = useTranslation()
  const view = useCodeMirrorViewContext()
  const { features } = useProjectContext()
  const activeEditorTheme = useActiveEditorTheme()
  const { currentDocumentId } = useEditorOpenDocContext()
  const { showPanel: showSchemaPanel } = useSchemaPanelLayout()
  const { setComposerSyncAvailable } = useComposerOverviewSync()
  const {
    updateSection: updateExtractedSection,
    updateParagraph: updateExtractedParagraph,
    removeParagraph: removeExtractedParagraph,
    removeSection: removeExtractedSection,
  } =
    useProjectStructureContext()
  const {
    document: composerDocument,
    stats,
    getOrderedChildren,
    moveBlock,
    updateBlock,
    clearBlockPatch,
    markBlockTextUnsynced,
    saveParagraphSummary,
    loading,
    error: summariesError,
    reloadSummaries,
  } = useRuntimeComposerDocument()
  const { applyMutation } = useComposerSourceSync(composerDocument)
  const [applyError, setApplyError] = useState<string | null>(null)
  const [themeStyles, setThemeStyles] = useState<CSSProperties>({})
  const composerDocumentRef = useRef(composerDocument)
  const currentDocumentIdRef = useRef(currentDocumentId)
  const markBlockTextUnsyncedRef = useRef(markBlockTextUnsynced)
  const hasVisibleBlocks = composerDocument
    ? getOrderedChildren(composerDocument.rootId).length > 0
    : false

  const schemaPanelEnabled = Boolean(features.schemaPanelVisible)

  useEffect(() => {
    composerDocumentRef.current = composerDocument
  }, [composerDocument])

  useEffect(() => {
    currentDocumentIdRef.current = currentDocumentId
  }, [currentDocumentId])

  useEffect(() => {
    markBlockTextUnsyncedRef.current = markBlockTextUnsynced
  }, [markBlockTextUnsynced])

  useEffect(() => {
    setComposerSyncAvailable(true)

    return () => {
      setComposerSyncAvailable(false)
    }
  }, [setComposerSyncAvailable])

  useEffect(() => {
    let disposed = false

    const loadThemeStyles = async () => {
      const theme = await loadComposerTheme(activeEditorTheme)

      if (!disposed) {
        setThemeStyles(composerThemeToCssVars(theme) as CSSProperties)
      }
    }

    void loadThemeStyles()

    return () => {
      disposed = true
    }
  }, [activeEditorTheme])

  useEffect(() => {
    if (!view) {
      return
    }

    const extension = EditorView.updateListener.of(update => {
      const latestComposerDocument = composerDocumentRef.current
      const latestCurrentDocumentId = currentDocumentIdRef.current

      if (
        update.transactions.some(transaction =>
          transaction.annotation(composerGeneratedSourceAnnotation)
        )
      ) {
        return
      }

      if (!update.docChanged) {
        return
      }

      if (!latestComposerDocument || !latestCurrentDocumentId) {
        return
      }

      for (const block of Object.values(latestComposerDocument.blocks)) {
        if (!('syncStatus' in block)) {
          continue
        }

        const sourceLink = block.sourceLinks[0]
        if (
          !sourceLink ||
          sourceLink.docId !== latestCurrentDocumentId ||
          sourceLink.from === undefined ||
          sourceLink.to === undefined
        ) {
          continue
        }

        let isAffected = false
        update.changes.iterChanges((fromA, toA) => {
          if (fromA <= sourceLink.to! && toA >= sourceLink.from!) {
            isAffected = true
          }
        })

        if (!isAffected) {
          continue
        }

        if (
          block.summary.status === 'generating' ||
          block.summary.status === 'error' ||
          block.syncStatus === 'text_unsynced'
        ) {
          continue
        }

        void markBlockTextUnsyncedRef.current(block.id)
      }
    })

    view.dispatch({ effects: StateEffect.appendConfig.of(extension) })
  }, [view])

  const handleUpdateBlock = async (
    id: string,
    patch: Partial<ComposerBlock>
  ) => {
    try {
      setApplyError(null)
      if (!composerDocument) return
      const block = composerDocument.blocks[id]
      if (!block) return

      if (
        (block.type === 'section' || block.type === 'subsection') &&
        typeof patch.title === 'string' &&
        patch.title.trim() &&
        patch.title !== block.title
      ) {
        await applyMutation(block, {
          type: 'rename-section',
          nextTitle: patch.title,
        })
        const sourceLink = block.sourceLinks[0]
        if (
          sourceLink?.docId &&
          sourceLink.from !== undefined &&
          sourceLink.to !== undefined
        ) {
          updateExtractedSection({
            docId: sourceLink.docId,
            from: sourceLink.from,
            to: sourceLink.to,
            title: patch.title,
          })
        }
        clearBlockPatch(id, ['title'])
        return
      }

      if (
        (block.type === 'figure' || block.type === 'table') &&
        typeof patch.caption === 'string' &&
        patch.caption.trim() &&
        patch.caption !== block.caption
      ) {
        await applyMutation(block, {
          type: 'update-caption',
          nextCaption: patch.caption,
        })
        const sourceLink = block.sourceLinks[0]
        if (sourceLink?.docId && sourceLink.sourceEntityId) {
          updateExtractedParagraph({
            docId: sourceLink.docId,
            paragraphId: sourceLink.sourceEntityId,
            patch: {
              caption: patch.caption,
              sectionTitle: patch.caption,
            },
          })
        }
        clearBlockPatch(id, ['caption'])
        return
      }

      if (
        block.type === 'paragraph' &&
        typeof patch.summary?.text === 'string' &&
        patch.summary.text.trim() &&
        patch.summary.text !== block.summary.text
      ) {
        await saveParagraphSummary(id, patch.summary.text)
        return
      }

      updateBlock(id, patch)
    } catch (error) {
      setApplyError(
        error instanceof Error ? error.message : t('something_went_wrong')
      )
    }
  }

  const handleDeleteBlock = async (block: ComposerBlock) => {
    try {
      setApplyError(null)
      const mutationResult = await applyMutation(block, { type: 'delete-block' })
      const sourceLink = block.sourceLinks[0]
      if (
        (block.type === 'section' || block.type === 'subsection') &&
        mutationResult.deletedRange
      ) {
        removeExtractedSection({
          docId: mutationResult.deletedRange.docId,
          from: mutationResult.deletedRange.from,
          to: mutationResult.deletedRange.to,
        })
      } else if (sourceLink?.docId && sourceLink.sourceEntityId) {
        removeExtractedParagraph(sourceLink.docId, sourceLink.sourceEntityId)
      }
    } catch (error) {
      setApplyError(
        error instanceof Error ? error.message : t('something_went_wrong')
      )
    }
  }

  const handleMoveBlock = async (
    draggedBlockId: string,
    targetBlockId: string,
    placement: 'before' | 'after' = 'before'
  ): Promise<boolean> => {
    try {
      setApplyError(null)
      if (!composerDocument) return false

      const draggedBlock = composerDocument.blocks[draggedBlockId]
      const targetBlock = composerDocument.blocks[targetBlockId]

      if (!draggedBlock || !targetBlock || draggedBlockId === targetBlockId) {
        return false
      }

      if (!draggedBlock.parentId || draggedBlock.parentId !== targetBlock.parentId) {
        return false
      }

      await applyMutation(draggedBlock, {
        type: 'move-block',
        targetBlock,
        placement,
      })
      moveBlock(draggedBlockId, targetBlockId, placement)
      return true
    } catch (error) {
      setApplyError(
        error instanceof Error ? error.message : t('something_went_wrong')
      )
      return false
    }
  }

  return (
    <div
      className={classnames('composer-editor h-100 overflow-hidden')}
      style={themeStyles}
    >
      <div className="composer-editor__content d-flex h-100">
        {schemaPanelEnabled && showSchemaPanel && (
          <SchemaPanel view={view} />
        )}

        <div className="flex-grow-1 d-flex flex-column overflow-hidden">
          {applyError && (
            <OLNotification
              type="error"
              content={applyError}
              className="mb-3"
            />
          )}
          {loading ? (
            <div className="flex-grow-1 d-flex flex-column align-items-center justify-content-center gap-3">
              <FullSizeLoadingSpinner />
              <div className="composer-editor__muted-text">
                {t('composer_editor_loading')}
              </div>
            </div>
          ) : summariesError ? (
            <div className="flex-grow-1 d-flex align-items-center justify-content-center overflow-auto">
              <div style={{ maxWidth: 720, width: '100%' }}>
                <OLNotification
                  type="error"
                  content={summariesError.message}
                  className="mb-3"
                />
                <OLButton variant="secondary" onClick={reloadSummaries}>
                  {t('composer_editor_retry')}
                </OLButton>
              </div>
            </div>
          ) : composerDocument ? (
            <div className="flex-grow-1 d-flex flex-column overflow-hidden">
              {hasVisibleBlocks ? (
                <ComposerBlockTree
                  document={composerDocument}
                  getOrderedChildren={getOrderedChildren}
                  onUpdateBlock={handleUpdateBlock}
                  onMoveBlock={handleMoveBlock}
                  onDeleteBlock={handleDeleteBlock}
                />
              ) : (
                <div className="flex-grow-1 d-flex align-items-center justify-content-center overflow-auto">
                  <div
                    className="composer-editor__empty-state border rounded-3 p-4 w-100"
                    style={{ maxWidth: 720 }}
                  >
                    <h3 className="h5 mb-2">
                      {t('composer_editor_no_blocks_title')}
                    </h3>
                    <p className="composer-editor__muted-text mb-0">
                      {t('composer_editor_runtime_empty_description')}
                    </p>
                  </div>
                </div>
              )}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}

export const ComposerEditorTopBar = memo(function ComposerEditorTopBar() {
  const { document: composerDocument, stats } = useRuntimeComposerDocument()

  return (
    <div className="composer-breadcrumb-stats">
      {composerDocument && <ComposerBlockStats stats={stats} />}
    </div>
  )
})

export default memo(ComposerEditor)
