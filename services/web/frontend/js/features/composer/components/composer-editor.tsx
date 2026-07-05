import {
  memo,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react'
import classnames from 'classnames'
import { StateEffect } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { useTranslation } from 'react-i18next'
import OLButton from '@/shared/components/ol/ol-button'
import OLNotification from '@/shared/components/ol/ol-notification'
import { FullSizeLoadingSpinner } from '@/shared/components/loading-spinner'
import { useCodeMirrorViewContext } from '@/features/source-editor/components/codemirror-context'
import {
  type FigureModalInsertData,
  FigureModalSource,
} from '@/features/source-editor/components/figure-modal/figure-modal-context'
import { SchemaPanel } from '@/features/schema-panel/components/schema-panel'
import useSchemaPanelLayout from '@/features/schema-panel/hooks/use-schema-panel-layout'
import { useComposerOverviewSync } from '@/features/schema-panel/context/composer-overview-sync-context'
import { useProjectContext } from '@/shared/context/project-context'
import { useEditorOpenDocContext } from '@/features/ide-react/context/editor-open-doc-context'
import { useModalsContext } from '@/features/ide-react/context/modals-context'
import { useActiveEditorTheme } from '@/shared/hooks/use-active-editor-theme'
import { useRuntimeComposerDocument } from '../hooks/use-runtime-composer-document'
import { useComposerCommandsContext } from '../context/composer-commands-context'
import {
  COMPOSER_BLOCK_TYPE,
  createComposerBlockIdentity,
  isComposerCaptionBlock,
  isComposerFileBlock,
  isComposerSectionBlock,
  type ComposerBlock,
  type ComposerInsertBlockKind,
  type ComposerBlockType,
} from '../types/composer'
import type { ComposerBlockMoveSlot } from '../utils/composer-block-move'
import { createComposerBlockIdPlaceholder } from '@/features/block-structure/markers'
import {
  composerGeneratedSourceAnnotation,
  composerHistoryOriginAnnotation,
} from '../utils/composer-editor-annotations'
import type { ComposerHistoryOrigin } from '../types/history-origin'
import { composerThemeToCssVars, loadComposerTheme } from '../utils/composer-theme'
import { ComposerBlockStats, ComposerBlockTree } from './composer-block-tree'
import type { ComposerInsertBlockType } from './composer-block-node'
import { ComposerCreateFileModal } from './composer-create-file-modal'
import { ComposerIncludeFileModal } from './composer-include-file-modal'
import { getComposerIncludePath } from '../utils/composer-include-path'

type DraftComposerBlock = ComposerBlock & {
  sourceId: string
  targetBlockId: string
  insertPosition: 'before' | 'after'
}

function getSectionLevel(blockType: ComposerInsertBlockKind) {
  if (blockType === COMPOSER_BLOCK_TYPE.SUBSECTION) {
    return 4
  }
  if (blockType === COMPOSER_BLOCK_TYPE.SUBSUBSECTION) {
    return 5
  }
  return 3
}

type ComposerInsertBlockPayload = {
  figureSource?: FigureModalSource
  figure?: FigureModalInsertData
  table?: {
    columns: number
    rows: number
  }
}

type IncludeInsertTarget = {
  targetBlock: ComposerBlock
  position: 'before' | 'after'
}

function getInsertHostDocId(block: ComposerBlock) {
  if (isComposerFileBlock(block)) {
    return block.sourceLinks[0]?.docId ?? block.docId ?? null
  }

  return block.docId ?? block.sourceLinks[0]?.docId ?? null
}

function isAgentOrigin(origin: ComposerHistoryOrigin | undefined) {
  return origin?.kind === 'agent-turn' || origin?.kind === 'agent-rollback'
}

function ComposerEditor() {
  const { t } = useTranslation()
  const view = useCodeMirrorViewContext()
  const { features } = useProjectContext()
  const activeEditorTheme = useActiveEditorTheme()
  const { currentDocumentId } = useEditorOpenDocContext()
  const { showGenericConfirmModal } = useModalsContext()
  const { showPanel: showSchemaPanel } = useSchemaPanelLayout()
  const { setComposerSyncAvailable } = useComposerOverviewSync()
  const {
    document: composerDocument,
    stats,
    getOrderedChildren,
    markBlockSummaryStale,
    loading,
    error: summariesError,
    reloadSummaries,
  } = useRuntimeComposerDocument()
  const {
    commandError,
    commandErrorVersion,
    isMoveSyncing,
    showMoveBlockedError,
    dispatchComposerCommand,
  } = useComposerCommandsContext()
  const [themeStyles, setThemeStyles] = useState<CSSProperties>({})
  const [isCommandErrorVisible, setIsCommandErrorVisible] = useState(false)
  const [draftBlock, setDraftBlock] = useState<DraftComposerBlock | null>(null)
  const [includeInsertTarget, setIncludeInsertTarget] =
    useState<IncludeInsertTarget | null>(null)
  const [createFileInsertTarget, setCreateFileInsertTarget] =
    useState<IncludeInsertTarget | null>(null)
  const composerDocumentRef = useRef(composerDocument)
  const currentDocumentIdRef = useRef(currentDocumentId)
  const markBlockSummaryStaleRef = useRef(markBlockSummaryStale)
  const hasVisibleBlocks = composerDocument
    ? getOrderedChildren(composerDocument.rootId).length > 0
    : false
  const includedDocIds = useMemo(() => {
    if (!composerDocument) {
      return []
    }

    return Object.values(composerDocument.blocks)
      .filter(
        block => isComposerFileBlock(block) && block.identity.kind === 'include'
      )
      .map(block => block.docId)
      .filter((docId): docId is string => Boolean(docId))
  }, [composerDocument])

  const schemaPanelEnabled = Boolean(features.schemaPanelVisible)

  useEffect(() => {
    composerDocumentRef.current = composerDocument
  }, [composerDocument])

  useEffect(() => {
    currentDocumentIdRef.current = currentDocumentId
  }, [currentDocumentId])

  useEffect(() => {
    markBlockSummaryStaleRef.current = markBlockSummaryStale
  }, [markBlockSummaryStale])

  useEffect(() => {
    if (!draftBlock || !composerDocument) {
      return
    }

    const realBlock = Object.values(composerDocument.blocks).find(
      block =>
        block.identity.kind === draftBlock.identity.kind &&
        block.identity.id === draftBlock.sourceId
    )
    if (!realBlock) {
      return
    }

    setDraftBlock(null)
  }, [composerDocument, draftBlock])

  useEffect(() => {
    if (!commandError) {
      setIsCommandErrorVisible(false)
      return
    }

    setIsCommandErrorVisible(true)

    const timeout = window.setTimeout(() => {
      setIsCommandErrorVisible(false)
    }, 2000)

    return () => {
      window.clearTimeout(timeout)
    }
  }, [commandError, commandErrorVersion])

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

      const historyOrigin = update.transactions
        .map(transaction =>
          transaction.annotation(composerHistoryOriginAnnotation)
        )
        .find(origin => origin !== undefined)
      if (isAgentOrigin(historyOrigin)) {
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
          block.syncStatus === 'summary_stale'
        ) {
          continue
        }

        void markBlockSummaryStaleRef.current(block.id, {
          ...(historyOrigin ? { origin: historyOrigin } : {}),
        })
      }
    })

    view.dispatch({ effects: StateEffect.appendConfig.of(extension) })
  }, [view])

  const handleUpdateBlock = async (
    id: string,
    patch: Partial<ComposerBlock>
  ) => {
    if (!composerDocument) return
    const block = composerDocument.blocks[id]
    if (!block) return

    if (
      isComposerSectionBlock(block) &&
      typeof patch.title === 'string' &&
      patch.title.trim() &&
      patch.title !== block.title
    ) {
      await dispatchComposerCommand({
        type: 'rename-section',
        blockId: id,
        nextTitle: patch.title,
      })
      return
    }

    if (
      isComposerCaptionBlock(block) &&
      typeof patch.caption === 'string' &&
      patch.caption.trim() &&
      patch.caption !== block.caption
    ) {
      await dispatchComposerCommand({
        type: 'update-caption',
        blockId: id,
        nextCaption: patch.caption,
      })
      return
    }

    if (
      block.type === COMPOSER_BLOCK_TYPE.PARAGRAPH &&
      typeof patch.summary?.text === 'string' &&
      patch.summary.text.trim() &&
      patch.summary.text !== block.summary.text
    ) {
      await dispatchComposerCommand({
        type: 'update-summary',
        blockId: id,
        nextSummary: patch.summary.text,
      })
      return
    }

    await dispatchComposerCommand({
      type: 'patch-block',
      blockId: id,
      patch,
    })
  }

  const createDraftBlock = (
    targetBlock: ComposerBlock,
    position: 'before' | 'after',
    blockType: ComposerInsertBlockType,
    payload?: ComposerInsertBlockPayload
  ) => {
    if (blockType === 'include') {
      setIncludeInsertTarget({ targetBlock, position })
      return
    }

    if (blockType === 'create-file') {
      setCreateFileInsertTarget({ targetBlock, position })
      return
    }

    if (blockType === COMPOSER_BLOCK_TYPE.FIGURE) {
      window.dispatchEvent(
        new CustomEvent('figure-modal:open', {
          detail: {
            source: payload?.figureSource ?? FigureModalSource.FILE_UPLOAD,
            onInsert: (figure: FigureModalInsertData) => {
              void insertEnvironmentBlock(targetBlock, position, blockType, {
                figure,
              })
            },
          },
        })
      )
      return
    }

    if (blockType === COMPOSER_BLOCK_TYPE.TABLE) {
      void insertEnvironmentBlock(targetBlock, position, blockType, payload)
      return
    }

    const insertsInsideFile =
      isComposerFileBlock(targetBlock) && targetBlock.sourceLinks.length === 0
    const parentId = insertsInsideFile
      ? targetBlock.id
      : targetBlock.parentId

    if (!composerDocument || !parentId) {
      return
    }

    const sourceId = createComposerBlockIdPlaceholder()
    const draftId = `draft:${sourceId}:${Date.now()}`
    const now = new Date().toISOString()
    const isParagraph = blockType === COMPOSER_BLOCK_TYPE.PARAGRAPH
    const block = {
      id: draftId,
      type: blockType,
      identity: createComposerBlockIdentity({
        kind: isParagraph ? 'paragraph' : 'section',
        id: draftId,
      }),
      sourceId,
      targetBlockId: targetBlock.id,
      insertPosition: position,
      parentId,
      childIds: [],
      order:
        insertsInsideFile
          ? position === 'before'
            ? -0.5
            : targetBlock.childIds.length + 0.5
          : position === 'before'
            ? targetBlock.order - 0.5
            : targetBlock.order + 0.5,
      docId: targetBlock.docId,
      sectionLevel: isParagraph ? targetBlock.sectionLevel : getSectionLevel(blockType),
      title: '',
      summary: {
        text: '',
        hasRecord: false,
      },
      sourceLinks: [],
      lastImportedAt: now,
      ...(isParagraph
        ? {
            syncStatus: 'empty' as const,
          }
        : {
            sectionTitle: '',
          }),
    } as DraftComposerBlock

    setDraftBlock(block)
  }

  const insertEnvironmentBlock = async (
    targetBlock: ComposerBlock,
    position: 'before' | 'after',
    blockType:
      | typeof COMPOSER_BLOCK_TYPE.FIGURE
      | typeof COMPOSER_BLOCK_TYPE.TABLE,
    payload?: ComposerInsertBlockPayload
  ) => {
    if (!composerDocument) {
      return
    }

    const sourceId = createComposerBlockIdPlaceholder()
    const caption =
      blockType === COMPOSER_BLOCK_TYPE.FIGURE
        ? 'Enter Caption'
        : 'Caption'

    await dispatchComposerCommand({
      type: 'insert-block',
      targetBlockId: targetBlock.id,
      position,
      blockType,
      sourceId,
      content: caption,
      figure: payload?.figure,
      table: payload?.table,
    })
  }

  const handleCancelDraftBlock = () => {
    setDraftBlock(null)
  }

  const insertIncludeFileAtTarget = (
    target: IncludeInsertTarget,
    projectPath: string
  ) => {
    if (!composerDocument) {
      return
    }

    const hostDocId = getInsertHostDocId(target.targetBlock)
    const hostPath = hostDocId
      ? composerDocument.sourceDocuments[hostDocId]?.path
      : null
    const includePath = getComposerIncludePath({ projectPath, hostPath })
    const sourceId = createComposerBlockIdPlaceholder()
    void dispatchComposerCommand({
      type: 'insert-block',
      targetBlockId: target.targetBlock.id,
      position: target.position,
      blockType: 'include',
      sourceId,
      content: includePath,
    })
  }

  const handleInsertIncludeFile = (projectPath: string) => {
    if (!includeInsertTarget) {
      return
    }

    insertIncludeFileAtTarget(includeInsertTarget, projectPath)
    setIncludeInsertTarget(null)
  }

  const handleCreateAndInsertFile = (_docId: string, projectPath: string) => {
    if (!createFileInsertTarget) {
      return
    }

    insertIncludeFileAtTarget(createFileInsertTarget, projectPath)
    setCreateFileInsertTarget(null)
  }

  const handleCommitDraftBlock = async (
    id: string,
    patch: Partial<ComposerBlock>
  ) => {
    if (!draftBlock || draftBlock.id !== id) {
      return
    }

    const content =
      draftBlock.type === COMPOSER_BLOCK_TYPE.PARAGRAPH
        ? patch.summary?.text?.trim()
        : patch.title?.trim()

    if (!content) {
      setDraftBlock(null)
      return
    }

    const result = await dispatchComposerCommand({
      type: 'insert-block',
      targetBlockId: draftBlock.targetBlockId,
      position: draftBlock.insertPosition,
      blockType: draftBlock.type as ComposerBlockType,
      sourceId: draftBlock.sourceId,
      content,
    })

    if (!result.ok) {
      return
    }

    setDraftBlock(null)
  }

  const handleDeleteBlock = (block: ComposerBlock) => {
    showGenericConfirmModal({
      title:
        isComposerFileBlock(block) && block.identity.kind === 'include'
          ? t('composer_delete_include_command')
          : isComposerFileBlock(block)
            ? t('composer_delete_file')
          : t('composer_delete_block'),
      message:
        isComposerFileBlock(block) && block.identity.kind === 'include'
          ? t('composer_confirm_delete_include_command')
          : isComposerFileBlock(block)
            ? t('composer_confirm_delete_file')
          : t('composer_confirm_delete_block'),
      confirmLabel: t('delete'),
      primaryVariant: 'danger',
      onConfirm: () => {
        void dispatchComposerCommand({
          type:
            isComposerFileBlock(block) && block.identity.kind === 'file'
              ? 'delete-file'
              : 'delete-block',
          blockId: block.id,
        })
      },
    })
  }

  const handleDeleteIncludeWithFile = (block: ComposerBlock) => {
    if (!isComposerFileBlock(block) || block.identity.kind !== 'include') {
      return
    }

    showGenericConfirmModal({
      title: t('composer_delete_include_and_file'),
      message: t('composer_confirm_delete_include_and_file'),
      confirmLabel: t('delete'),
      primaryVariant: 'danger',
      onConfirm: () => {
        void dispatchComposerCommand({
          type: 'delete-block',
          blockId: block.id,
          deleteIncludedFile: true,
        })
      },
    })
  }

  const handleDeleteSectionHeader = (block: ComposerBlock) => {
    if (!isComposerSectionBlock(block)) {
      return
    }

    showGenericConfirmModal({
      title: t('composer_delete_section_header'),
      message: t('composer_confirm_delete_section_header'),
      confirmLabel: t('delete'),
      primaryVariant: 'danger',
      onConfirm: () => {
        void dispatchComposerCommand({
          type: 'delete-section-header',
          blockId: block.id,
        })
      },
    })
  }

  const handleMoveBlock = async (
    draggedBlockId: string,
    targetBlockId: string,
    slot: ComposerBlockMoveSlot = 'after-sibling'
  ): Promise<boolean> => {
    if (!composerDocument) {
      return false
    }

    const draggedBlock = composerDocument.blocks[draggedBlockId]
    const targetBlock = composerDocument.blocks[targetBlockId]

    if (!draggedBlock || !targetBlock) {
      return false
    }

    const result = await dispatchComposerCommand({
      type: 'move-block',
      draggedBlockId,
      targetBlockId,
      slot,
      expectedDraggedParentId: draggedBlock.parentId,
      expectedTargetParentId: targetBlock.parentId,
    })
    return result.ok
  }

  return (
    <div
      className={classnames('composer-editor h-100 overflow-hidden')}
      style={themeStyles}
    >
      {commandError && (
        <div
          key={commandErrorVersion}
          className={classnames('composer-editor__command-toast', {
            'composer-editor__command-toast--visible': isCommandErrorVisible,
          })}
          aria-live="polite"
          role="status"
        >
          {commandError}
        </div>
      )}
      {includeInsertTarget && (
        <ComposerIncludeFileModal
          excludedDocIds={[
            ...includedDocIds,
            getInsertHostDocId(includeInsertTarget.targetBlock),
          ].filter((docId): docId is string => Boolean(docId))}
          onCancel={() => setIncludeInsertTarget(null)}
          onInsert={handleInsertIncludeFile}
        />
      )}
      {createFileInsertTarget && (
        <ComposerCreateFileModal
          onCancel={() => setCreateFileInsertTarget(null)}
          onCreated={handleCreateAndInsertFile}
        />
      )}
      <div className="composer-editor__content d-flex h-100">
        {schemaPanelEnabled && showSchemaPanel && (
          <SchemaPanel view={view} />
        )}

        <div className="flex-grow-1 d-flex flex-column overflow-hidden">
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
                  moveDisabled={isMoveSyncing}
                  onMoveBlocked={showMoveBlockedError}
                  onDeleteBlock={handleDeleteBlock}
                  onDeleteIncludeWithFile={handleDeleteIncludeWithFile}
                  onDeleteSectionHeader={handleDeleteSectionHeader}
                  draftBlock={draftBlock}
                  onInsertBlock={createDraftBlock}
                  onCommitDraftBlock={handleCommitDraftBlock}
                  onCancelDraftBlock={handleCancelDraftBlock}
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
