import {
  ElementType,
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react'
import classNames from 'classnames'
import useIsMounted from '../../../shared/hooks/use-is-mounted'
import { EditorView } from '@codemirror/view'
import { EditorState } from '@codemirror/state'
import CodeMirrorView from './codemirror-view'
import CodeMirrorSearch from './codemirror-search'
import { CodeMirrorToolbar } from './codemirror-toolbar'
import { CodemirrorOutline } from './codemirror-outline'
import { CodeMirrorCommandTooltip } from './codemirror-command-tooltip'
import importOverleafModules from '../../../../macros/import-overleaf-module.macro'
import { FigureModal } from './figure-modal/figure-modal'
import { ReviewPanelProviders } from '@/features/review-panel/context/review-panel-providers'
import { ReviewPanelRoot } from '@/features/review-panel/components/review-panel-root'
import ReviewPanelHeader from '@/features/review-panel/components/review-panel-header'
import useReviewPanelLayout from '@/features/review-panel/hooks/use-review-panel-layout'
import { SchemaPanelProviders } from '@/features/schema-panel/context/schema-panel-providers'
import { SchemaPanelRoot } from '@/features/schema-panel/components/schema-panel-root'
import SchemaPanelHeader from '@/features/schema-panel/components/schema-panel-header'
import useSchemaPanelLayout from '@/features/schema-panel/hooks/use-schema-panel-layout'
import ReviewTooltipMenu from '@/features/review-panel/components/review-tooltip-menu'
import {
  CodeMirrorStateContext,
  CodeMirrorViewContext,
  useCodeMirrorViewContext,
} from './codemirror-context'
import MathPreviewTooltip from './math-preview-tooltip'
import ComposerEditor, {
  ComposerEditorTopBar,
} from '@/features/composer/components/composer-editor'
import EditorContextMenu from './editor-context-menu'
import EditorSwitch from './editor-switch'
import OLButton from '@/shared/components/ol/ol-button'
import { useToolbarMenuBarEditorCommands } from '@/features/ide-redesign/hooks/use-toolbar-menu-editor-commands'
import { useProjectContext } from '@/shared/context/project-context'
import { useFeatureFlag } from '@/shared/context/split-test-context'
import { useEditorPropertiesContext } from '@/features/ide-react/context/editor-properties-context'
import { useIsNewEditorEnabled } from '@/features/ide-redesign/utils/new-editor-utils'
import { useEditorViewContext } from '@/features/ide-react/context/editor-view-context'
import { useRailContext } from '@/features/ide-redesign/contexts/rail-context'
import { useSchemaPanelView } from '@/features/schema-panel/context/schema-panel-view-context'
import useCodeMirrorScope from '../hooks/use-codemirror-scope'
import {
  ProjectStructureSyncBridge,
  useProjectStructureContext,
} from '@/features/block-structure'
import { useModalsContext } from '@/features/ide-react/context/modals-context'
import { useFigurePreviewOpener } from '@/features/schema-panel/hooks/use-figure-preview-opener'
import {
  FIGURE_PREVIEW_REQUEST_EVENT,
  type FigurePreviewRequestDetail,
} from '@/features/schema-panel/utils/figure-preview'
import {
  isSchemaPanelViewRequest,
  SCHEMA_PANEL_VIEW_REQUEST_EVENT,
} from '@/features/schema-panel/utils/schema-panel-view-events'

// TODO: remove this when definitely no longer used
export * from './codemirror-context'

const sourceEditorComponents = importOverleafModules(
  'sourceEditorComponents'
) as { import: { default: ElementType }; path: string }[]

function ProjectInitializationButton() {
  const { initializeProjectMarkers } = useProjectStructureContext()
  const { showGenericMessageModal } = useModalsContext()
  const [isInitializing, setIsInitializing] = useState(false)

  const handleClick = useCallback(async () => {
    if (isInitializing) {
      return
    }

    setIsInitializing(true)
    try {
      await initializeProjectMarkers()
    } catch (error) {
      console.error('[Composer] Failed to initialize project markers:', error)
      showGenericMessageModal(
        'Project initialization failed',
        error instanceof Error
          ? error.message
          : 'Failed to initialize project markers.'
      )
    } finally {
      setIsInitializing(false)
    }
  }, [initializeProjectMarkers, isInitializing, showGenericMessageModal])

  return (
    <OLButton
      id="composer-project-initialization"
      variant="secondary"
      size="sm"
      disabled={isInitializing}
      isLoading={isInitializing}
      loadingLabel="Initializing..."
      onClick={handleClick}
    >
      Project Initialization
    </OLButton>
  )
}

function CodeMirrorEditor() {
  // create the initial state
  const [state, setState] = useState(() => {
    return EditorState.create()
  })

  const isMounted = useIsMounted()
  const editContextEnabled = useFeatureFlag('edit-context')

  // create the view using the initial state and intercept transactions
  const viewRef = useRef<EditorView | null>(null)
  if (viewRef.current === null) {
    if (!editContextEnabled) {
      // @ts-expect-error (disable EditContext-based editing until stable)
      EditorView.EDIT_CONTEXT = false
    }

    const view = new EditorView({
      state,
      dispatchTransactions: trs => {
        view.update(trs)
        if (isMounted.current) {
          setState(view.state)
        }
      },
    })
    viewRef.current = view
  }

  useEffect(() => {
    return () => {
      viewRef.current?.destroy()
    }
  }, [])

  return (
    <CodeMirrorStateContext.Provider value={state}>
      <CodeMirrorViewContext.Provider value={viewRef.current}>
        <CodeMirrorEditorComponents />
      </CodeMirrorViewContext.Provider>
    </CodeMirrorStateContext.Provider>
  )
}

function CodeMirrorEditorComponents() {
  return (
    <ReviewPanelProviders>
      <SchemaPanelProviders>
        <CodeMirrorEditorContent />
      </SchemaPanelProviders>
    </ReviewPanelProviders>
  )
}

function CodeMirrorEditorContent() {
  useToolbarMenuBarEditorCommands()
  const { features } = useProjectContext()
  const { showVisual } = useEditorPropertiesContext()
  const view = useCodeMirrorViewContext()
  const { setView } = useEditorViewContext()
  const newEditor = useIsNewEditorEnabled()
  const { selectedTab, isOpen, openTab, setIsOpen } = useRailContext()
  const { setView: setSchemaPanelView } = useSchemaPanelView()
  const openFigurePreview = useFigurePreviewOpener()
  const { showHeader: showReviewPanelHeader } = useReviewPanelLayout()
  const { showHeader: showSchemaPanelHeader, showPanel: showSchemaPanel } =
    useSchemaPanelLayout()
  const previousShowVisualRef = useRef(showVisual)

  useCodeMirrorScope(view)

  useEffect(() => {
    const handleFigurePreviewRequest = (event: Event) => {
      const { path } = (event as CustomEvent<FigurePreviewRequestDetail>).detail
      openFigurePreview(path)
    }

    window.addEventListener(
      FIGURE_PREVIEW_REQUEST_EVENT,
      handleFigurePreviewRequest
    )

    return () => {
      window.removeEventListener(
        FIGURE_PREVIEW_REQUEST_EVENT,
        handleFigurePreviewRequest
      )
    }
  }, [openFigurePreview])

  useEffect(() => {
    const handleSchemaPanelViewRequest = (event: Event) => {
      if (!isSchemaPanelViewRequest(event)) {
        return
      }
      setSchemaPanelView(event.detail.view)
    }

    window.addEventListener(
      SCHEMA_PANEL_VIEW_REQUEST_EVENT,
      handleSchemaPanelViewRequest
    )

    return () => {
      window.removeEventListener(
        SCHEMA_PANEL_VIEW_REQUEST_EVENT,
        handleSchemaPanelViewRequest
      )
    }
  }, [setSchemaPanelView])

  useEffect(() => {
    setView(view)

    return () => {
      setView(null)
    }
  }, [setView, view])

  useEffect(() => {
    if (
      showVisual &&
      selectedTab === 'review-panel' &&
      features.schemaPanelVisible
    ) {
      setSchemaPanelView('overview')
      openTab('schema-panel')

      if (!isOpen) {
        setIsOpen(false)
      }
    }
  }, [
    features.schemaPanelVisible,
    isOpen,
    openTab,
    selectedTab,
    setIsOpen,
    setSchemaPanelView,
    showVisual,
  ])

  useEffect(() => {
    const wasShowingComposer = previousShowVisualRef.current
    previousShowVisualRef.current = showVisual

    if (wasShowingComposer && !showVisual && showSchemaPanel) {
      setSchemaPanelView('cur_file')
    }
  }, [setSchemaPanelView, showSchemaPanel, showVisual])

  const showComposer = showVisual

  return (
    <>
      <ProjectStructureSyncBridge
        activationKey={showComposer ? 'composer' : 'source'}
        view={view}
      />
      <CodemirrorOutline />
      <div className="tw:flex tw:h-full tw:flex-col tw:overflow-hidden">
        {showComposer && (
          <div className="ol-cm-toolbar-portal composer-mode-toolbar-portal">
            {newEditor && showReviewPanelHeader && <ReviewPanelHeader />}
            {newEditor && showSchemaPanelHeader && <SchemaPanelHeader />}
            <div
              className={classNames('composer-mode-toolbar-stack', {
                'ol-cm-toolbar-wrapper-indented':
                  newEditor &&
                  (showReviewPanelHeader || showSchemaPanelHeader),
              })}
            >
              <div className="composer-mode-toolbar">
                <EditorSwitch />
                <div className="composer-mode-toolbar__actions">
                  <ProjectInitializationButton />
                </div>
              </div>
              <ComposerEditorTopBar />
            </div>
          </div>
        )}
        <div className="tw:relative tw:grow tw:overflow-hidden">
          {!showComposer && <CodeMirrorView />}
          {showComposer && <ComposerEditor />}
        </div>
        {!showComposer && <CodeMirrorToolbar />}
        <CodeMirrorCommandTooltip />
        <MathPreviewTooltip />
        <EditorContextMenu />
        {(features.trackChangesVisible || features.schemaPanelVisible) && (
          <ReviewTooltipMenu />
        )}
        {features.trackChangesVisible && <ReviewPanelRoot />}
        {features.schemaPanelVisible && !showComposer && <SchemaPanelRoot />}
        {sourceEditorComponents.map(
          ({ import: { default: Component }, path }) => (
            <Component key={path} />
          )
        )}
      </div>
      <FigureModal />
      <CodeMirrorSearch />
    </>
  )
}

export default memo(CodeMirrorEditor)
