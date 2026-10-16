import { useEffect, useMemo, useRef } from 'react'
import { Panel, PanelGroup } from 'react-resizable-panels'
import {
  Braces,
  FileCode2,
  FileImage,
  FileText,
  History,
  type LucideIcon,
  MoreHorizontal,
  PanelRightClose,
  SplitSquareHorizontal,
  X,
} from 'lucide-react'
import { Button } from '@/shared/components/ui/button'
import Tooltip from '@/shared/components/shadcn/tooltip'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/shared/components/ui/dropdown-menu'
import { Badge } from '@/shared/components/ui/badge'
import { HorizontalResizeHandle } from '@/features/ide-react/components/resize/horizontal-resize-handle'
import { useEditorManagerContext } from '@/features/ide-react/context/editor-manager-context'
import { useEditorOpenDocContext } from '@/features/ide-react/context/editor-open-doc-context'
import { useEditorPropertiesContext } from '@/features/ide-react/context/editor-properties-context'
import { useFileTreeData } from '@/shared/context/file-tree-data-context'
import { useProjectContext } from '@/shared/context/project-context'
import { useLayoutContext } from '@/shared/context/layout-context'
import { findFileRefEntityById } from '@/features/ide-react/util/find-doc-entity-by-id'
import { fileViewFile } from '@/features/ide-react/util/file-view'
import FileView from '@/features/file-view/components/file-view'
import PdfPreview from '@/features/pdf-preview/components/pdf-preview'
import HistoryContainer from '@/features/ide-react/components/history-container'
import EditorPanel from '../editor-panel'
import {
  getWorkspaceTabId,
  useEditorWorkspaceContext,
  WorkspaceGroup,
  WorkspaceTab,
} from '../../contexts/editor-workspace-context'

function TabIcon({ kind }: { kind: WorkspaceTab['kind'] }) {
  const Icon =
    kind === 'source'
      ? FileCode2
      : kind === 'composer'
        ? Braces
        : kind === 'asset'
          ? FileImage
          : kind === 'history'
            ? History
            : FileText
  return <Icon aria-hidden="true" />
}

function WorkspaceTabButton({
  tab,
  active,
}: {
  tab: WorkspaceTab
  active: boolean
}) {
  const { activateTab, closeTab, closeOtherTabs, openToSide } =
    useEditorWorkspaceContext()
  const tabId = getWorkspaceTabId(tab)
  const canOpenToSide = tab.kind === 'asset' || tab.kind === 'output-pdf'

  return (
    <div
      className="editor-workspace-tab"
      data-active={active || undefined}
      role="presentation"
    >
      <button
        type="button"
        role="tab"
        aria-selected={active}
        className="editor-workspace-tab__main"
        onClick={() => activateTab(tabId)}
        title={tab.title}
      >
        <TabIcon kind={tab.kind} />
        <span>{tab.title}</span>
      </button>
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        className="editor-workspace-tab__close"
        aria-label={`Close ${tab.title}`}
        onClick={() => closeTab(tabId)}
      >
        <X />
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            className="editor-workspace-tab__menu"
            aria-label={`More actions for ${tab.title}`}
          >
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          {canOpenToSide && (
            <DropdownMenuItem onSelect={() => openToSide(tabId)}>
              <SplitSquareHorizontal />
              Open to the side
            </DropdownMenuItem>
          )}
          {canOpenToSide && <DropdownMenuSeparator />}
          <DropdownMenuItem onSelect={() => closeOtherTabs(tabId)}>
            Close other tabs
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => closeTab(tabId)}>
            Close
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}

function WorkspaceTabAction({
  id,
  label,
  icon: Icon,
  onClick,
}: {
  id: string
  label: string
  icon: LucideIcon
  onClick: () => void
}) {
  return (
    <Tooltip
      id={id}
      description={label}
      overlayProps={{ placement: 'bottom' }}
    >
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className="editor-workspace-tab-action"
        aria-label={label}
        onClick={onClick}
      >
        <Icon aria-hidden="true" />
      </Button>
    </Tooltip>
  )
}

function WorkspaceTabStrip({ group }: { group: WorkspaceGroup }) {
  const { tabs, closeSecondaryGroup, openTab, openToSide } =
    useEditorWorkspaceContext()
  const groupTabs = useMemo(
    () =>
      group.tabIds
        .map(tabId => tabs.find(tab => getWorkspaceTabId(tab) === tabId))
        .filter((tab): tab is WorkspaceTab => Boolean(tab)),
    [group.tabIds, tabs]
  )

  return (
    <div className="editor-workspace-tabs">
      <div className="editor-workspace-tabs__scroll" role="tablist">
        {groupTabs.map(tab => {
          const tabId = getWorkspaceTabId(tab)
          return (
            <WorkspaceTabButton
              key={tabId}
              tab={tab}
              active={group.activeTabId === tabId}
            />
          )
        })}
      </div>
      {group.id === 'primary' && (
        <div
          className="editor-workspace-tab-actions"
          role="group"
          aria-label="Workspace actions"
        >
          <WorkspaceTabAction
            id="open-workspace-composer"
            label="Open Composer"
            icon={Braces}
            onClick={() => openTab({ kind: 'composer', title: 'Composer' })}
          />
          <WorkspaceTabAction
            id="open-workspace-pdf-to-side"
            label="Open PDF to the side"
            icon={SplitSquareHorizontal}
            onClick={() => {
              const tabId = openTab({
                kind: 'output-pdf',
                title: 'Compiled PDF',
              })
              openToSide(tabId)
            }}
          />
          <WorkspaceTabAction
            id="open-workspace-history"
            label="Open history"
            icon={History}
            onClick={() => openTab({ kind: 'history', title: 'History' })}
          />
        </div>
      )}
      {group.id === 'secondary' && (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="editor-workspace-group-close"
          aria-label="Close secondary group"
          onClick={closeSecondaryGroup}
        >
          <PanelRightClose />
        </Button>
      )}
    </div>
  )
}

function EmptyWorkspace() {
  return (
    <div className="editor-workspace-empty">
      <FileText aria-hidden="true" />
      <p>Open a file from the project tools to begin.</p>
    </div>
  )
}

function WorkspaceAsset({ fileId }: { fileId: string }) {
  const { fileTreeData } = useFileTreeData()
  const file = findFileRefEntityById(fileTreeData, fileId)

  if (!file) {
    return (
      <div className="editor-workspace-empty">
        <FileImage aria-hidden="true" />
        <p>This file is no longer available.</p>
      </div>
    )
  }

  return <FileView file={fileViewFile(file)} key={file._id} />
}

function WorkspaceContent({ tab }: { tab: WorkspaceTab | null }) {
  if (!tab) return <EmptyWorkspace />

  switch (tab.kind) {
    case 'source':
    case 'composer':
      return null
    case 'asset':
      return <WorkspaceAsset fileId={tab.fileId} />
    case 'output-pdf':
      return <PdfPreview />
    case 'history':
      return <HistoryContainer />
  }
}

function WorkspaceGroupView({
  group,
  tab,
}: {
  group: WorkspaceGroup
  tab: WorkspaceTab | null
}) {
  return (
    <section
      className="editor-workspace-group"
      aria-label={
        group.id === 'primary'
          ? 'Primary editor group'
          : 'Secondary editor group'
      }
    >
      <WorkspaceTabStrip group={group} />
      <div className="editor-workspace-group__content">
        {group.id === 'primary' && (
          <div
            className="editor-workspace-runtime-layer"
            hidden={tab?.kind !== 'source' && tab?.kind !== 'composer'}
          >
            <EditorPanel />
          </div>
        )}
        {(group.id === 'secondary' ||
          (tab?.kind !== 'source' && tab?.kind !== 'composer')) && (
          <div className="editor-workspace-document-layer">
            <WorkspaceContent tab={tab} />
          </div>
        )}
      </div>
    </section>
  )
}

function WorkspaceRuntimeBridge() {
  const { activePrimaryTab, openTab } = useEditorWorkspaceContext()
  const { openDocWithId } = useEditorManagerContext()
  const { currentDocumentId, openDocName } = useEditorOpenDocContext()
  const { setShowVisual } = useEditorPropertiesContext()
  const { setView } = useLayoutContext()
  const previousDocumentId = useRef<string | null>(null)

  useEffect(() => {
    if (!activePrimaryTab) return
    const currentDocumentChanged = Boolean(
      currentDocumentId && previousDocumentId.current !== currentDocumentId
    )

    if (activePrimaryTab.kind === 'source') {
      setShowVisual(false)
      setView('editor')
      if (
        activePrimaryTab.docId !== currentDocumentId &&
        !currentDocumentChanged
      ) {
        void openDocWithId(activePrimaryTab.docId)
      }
    } else if (activePrimaryTab.kind === 'composer') {
      setShowVisual(true)
      setView('editor')
    } else if (activePrimaryTab.kind === 'asset') {
      setView('file')
    } else if (activePrimaryTab.kind === 'output-pdf') {
      setView('pdf')
    } else {
      setView('history')
    }
  }, [
    activePrimaryTab,
    currentDocumentId,
    openDocWithId,
    setShowVisual,
    setView,
  ])

  useEffect(() => {
    if (
      !currentDocumentId ||
      previousDocumentId.current === currentDocumentId
    ) {
      return
    }
    previousDocumentId.current = currentDocumentId
    openTab({
      kind: 'source',
      docId: currentDocumentId,
      title: openDocName ?? 'Untitled.tex',
    })
  }, [currentDocumentId, openDocName, openTab])

  return null
}

export default function EditorWorkspace() {
  const { primary, secondary, activePrimaryTab, activeSecondaryTab } =
    useEditorWorkspaceContext()
  const { currentDocumentId, openDocName } = useEditorOpenDocContext()
  const { projectId } = useProjectContext()

  return (
    <div className="editor-workspace">
      <WorkspaceRuntimeBridge />
      {secondary ? (
        <PanelGroup
          autoSaveId={`editor-workspace-groups-${projectId}`}
          direction="horizontal"
          className="editor-workspace-groups"
        >
          <Panel id="editor-workspace-primary" order={1} minSize={30}>
            <WorkspaceGroupView group={primary} tab={activePrimaryTab} />
          </Panel>
          <HorizontalResizeHandle
            resizable
            className="editor-workspace-split-handle"
          />
          <Panel
            id="editor-workspace-secondary"
            order={2}
            minSize={24}
            defaultSize={44}
          >
            <WorkspaceGroupView group={secondary} tab={activeSecondaryTab} />
          </Panel>
        </PanelGroup>
      ) : (
        <WorkspaceGroupView group={primary} tab={activePrimaryTab} />
      )}
      {activePrimaryTab?.kind !== 'source' &&
        activePrimaryTab?.kind !== 'composer' &&
        currentDocumentId && (
          <Badge variant="secondary" className="editor-workspace-context-badge">
            <FileCode2 />
            Context: {openDocName ?? 'source document'}
          </Badge>
        )}
    </div>
  )
}
