import usePersistedState from '@/shared/hooks/use-persisted-state'
import { useProjectContext } from '@/shared/context/project-context'
import {
  createContext,
  FC,
  useCallback,
  useContext,
  useEffect,
  useMemo,
} from 'react'
import { RailTabKey, useRailContext } from './rail-context'
import { useFileTreeData } from '@/shared/context/file-tree-data-context'
import {
  findDocEntityById,
  findFileRefEntityById,
} from '@/features/ide-react/util/find-doc-entity-by-id'

export type WorkspaceTab =
  | { kind: 'source'; docId: string; title: string }
  | { kind: 'composer'; title: string }
  | { kind: 'asset'; fileId: string; title: string }
  | { kind: 'output-pdf'; title: string }
  | { kind: 'history'; title: string }

export type WorkspaceGroupId = 'primary' | 'secondary'

export type WorkspaceGroup = {
  id: WorkspaceGroupId
  tabIds: string[]
  activeTabId: string | null
}

export type RightToolKey =
  | 'file-tree'
  | 'project-search'
  | 'review'
  | 'schema'
  | 'chat'
  | 'integrations'
  | 'workbench'

type WorkspaceState = {
  tabs: WorkspaceTab[]
  primary: WorkspaceGroup
  secondary: WorkspaceGroup | null
}

type OpenTabOptions = {
  activate?: boolean
  group?: WorkspaceGroupId
}

type EditorWorkspaceContextValue = WorkspaceState & {
  activePrimaryTab: WorkspaceTab | null
  activeSecondaryTab: WorkspaceTab | null
  openTab: (tab: WorkspaceTab, options?: OpenTabOptions) => string
  activateTab: (tabId: string) => void
  closeTab: (tabId: string) => void
  closeOtherTabs: (tabId: string) => void
  openToSide: (tabId: string) => void
  closeSecondaryGroup: () => void
  setActiveRightTool: (tool: RightToolKey) => void
  toggleToolsSidebar: () => void
}

const EditorWorkspaceContext = createContext<
  EditorWorkspaceContextValue | undefined
>(undefined)

const rightToolToRailTab: Record<RightToolKey, RailTabKey> = {
  'file-tree': 'file-tree',
  'project-search': 'full-project-search',
  review: 'review-panel',
  schema: 'schema-panel',
  chat: 'chat',
  integrations: 'integrations',
  workbench: 'workbench',
}

export function getWorkspaceTabId(tab: WorkspaceTab) {
  switch (tab.kind) {
    case 'source':
      return `source:${tab.docId}`
    case 'asset':
      return `asset:${tab.fileId}`
    case 'composer':
      return 'composer'
    case 'output-pdf':
      return 'output-pdf'
    case 'history':
      return 'history'
  }
}

function createEmptyWorkspaceState(): WorkspaceState {
  return {
    tabs: [],
    primary: { id: 'primary', tabIds: [], activeTabId: null },
    secondary: null,
  }
}

function findGroupForTab(state: WorkspaceState, tabId: string) {
  if (state.primary.tabIds.includes(tabId)) {
    return state.primary
  }
  if (state.secondary?.tabIds.includes(tabId)) {
    return state.secondary
  }
  return null
}

function nextActiveTabId(tabIds: string[], closedIndex: number) {
  return tabIds[closedIndex] ?? tabIds[closedIndex - 1] ?? null
}

export const EditorWorkspaceProvider: FC<React.PropsWithChildren> = ({
  children,
}) => {
  const { projectId, project } = useProjectContext()
  const { fileTreeData } = useFileTreeData()
  const { openTab: openRailTab, togglePane: toggleRailPane } = useRailContext()
  const [state, setState] = usePersistedState<WorkspaceState>(
    `editor-workspace.v1.${projectId}`,
    createEmptyWorkspaceState()
  )

  useEffect(() => {
    if (state.primary.tabIds.length > 0 || !project?.rootDocId) {
      return
    }

    const rootTab: WorkspaceTab = {
      kind: 'source',
      docId: project.rootDocId,
      title: 'main.tex',
    }
    const rootTabId = getWorkspaceTabId(rootTab)
    setState({
      tabs: [rootTab],
      primary: {
        id: 'primary',
        tabIds: [rootTabId],
        activeTabId: rootTabId,
      },
      secondary: null,
    })
  }, [project?.rootDocId, setState, state.primary.tabIds.length])

  useEffect(() => {
    if (!fileTreeData) return

    setState(current => {
      const tabs = current.tabs.flatMap(tab => {
        if (tab.kind === 'source') {
          const doc = findDocEntityById(fileTreeData, tab.docId)
          return doc ? [{ ...tab, title: doc.name }] : []
        }
        if (tab.kind === 'asset') {
          const file = findFileRefEntityById(fileTreeData, tab.fileId)
          return file ? [{ ...tab, title: file.name }] : []
        }
        return [tab]
      })
      const validIds = new Set(tabs.map(getWorkspaceTabId))
      const normalizeGroup = (group: WorkspaceGroup) => {
        const tabIds = group.tabIds.filter(tabId => validIds.has(tabId))
        return {
          ...group,
          tabIds,
          activeTabId: tabIds.includes(group.activeTabId ?? '')
            ? group.activeTabId
            : (tabIds[tabIds.length - 1] ?? null),
        }
      }
      let primary = normalizeGroup(current.primary)
      let nextTabs = tabs

      if (primary.tabIds.length === 0 && project?.rootDocId) {
        const rootDoc = findDocEntityById(fileTreeData, project.rootDocId)
        if (rootDoc) {
          const rootTab: WorkspaceTab = {
            kind: 'source',
            docId: rootDoc._id,
            title: rootDoc.name,
          }
          const rootTabId = getWorkspaceTabId(rootTab)
          nextTabs = [...nextTabs, rootTab]
          primary = {
            id: 'primary',
            tabIds: [rootTabId],
            activeTabId: rootTabId,
          }
        }
      }

      const secondary = current.secondary
        ? normalizeGroup(current.secondary)
        : null
      const nextSecondary = secondary?.tabIds.length ? secondary : null
      const changed =
        JSON.stringify(current.tabs) !== JSON.stringify(nextTabs) ||
        JSON.stringify(current.primary) !== JSON.stringify(primary) ||
        JSON.stringify(current.secondary) !== JSON.stringify(nextSecondary)

      return changed
        ? { tabs: nextTabs, primary, secondary: nextSecondary }
        : current
    })
  }, [fileTreeData, project?.rootDocId, setState])

  const openTab = useCallback(
    (tab: WorkspaceTab, options: OpenTabOptions = {}) => {
      const tabId = getWorkspaceTabId(tab)
      const requestedGroup =
        tab.kind === 'source' || tab.kind === 'composer'
          ? 'primary'
          : (options.group ?? 'primary')
      const activate = options.activate ?? true

      setState(current => {
        const existingGroup = findGroupForTab(current, tabId)
        const tabs = current.tabs.some(
          item => getWorkspaceTabId(item) === tabId
        )
          ? current.tabs.map(item =>
              getWorkspaceTabId(item) === tabId ? tab : item
            )
          : [...current.tabs, tab]

        if (existingGroup) {
          const groupId = existingGroup.id
          return {
            ...current,
            tabs,
            [groupId]: {
              ...existingGroup,
              activeTabId: activate ? tabId : existingGroup.activeTabId,
            },
          }
        }

        if (requestedGroup === 'secondary') {
          const secondary = current.secondary ?? {
            id: 'secondary' as const,
            tabIds: [],
            activeTabId: null,
          }
          return {
            ...current,
            tabs,
            secondary: {
              ...secondary,
              tabIds: [...secondary.tabIds, tabId],
              activeTabId: activate ? tabId : secondary.activeTabId,
            },
          }
        }

        return {
          ...current,
          tabs,
          primary: {
            ...current.primary,
            tabIds: [...current.primary.tabIds, tabId],
            activeTabId: activate ? tabId : current.primary.activeTabId,
          },
        }
      })

      return tabId
    },
    [setState]
  )

  const activateTab = useCallback(
    (tabId: string) => {
      setState(current => {
        const group = findGroupForTab(current, tabId)
        if (!group) return current
        return {
          ...current,
          [group.id]: { ...group, activeTabId: tabId },
        }
      })
    },
    [setState]
  )

  const closeTab = useCallback(
    (tabId: string) => {
      setState(current => {
        const group = findGroupForTab(current, tabId)
        if (!group) return current
        const closedIndex = group.tabIds.indexOf(tabId)
        const tabIds = group.tabIds.filter(id => id !== tabId)
        let nextGroup = {
          ...group,
          tabIds,
          activeTabId:
            group.activeTabId === tabId
              ? nextActiveTabId(tabIds, closedIndex)
              : group.activeTabId,
        }
        const nextSecondary =
          group.id === 'secondary' && tabIds.length === 0 ? null : nextGroup
        let tabs = current.tabs.filter(
          item => getWorkspaceTabId(item) !== tabId
        )

        if (
          group.id === 'primary' &&
          nextGroup.tabIds.length === 0 &&
          project?.rootDocId
        ) {
          const rootDoc = fileTreeData
            ? findDocEntityById(fileTreeData, project.rootDocId)
            : null
          const rootTab: WorkspaceTab = {
            kind: 'source',
            docId: project.rootDocId,
            title: rootDoc?.name ?? 'main.tex',
          }
          const rootTabId = getWorkspaceTabId(rootTab)
          tabs = [...tabs, rootTab]
          nextGroup = {
            ...nextGroup,
            tabIds: [rootTabId],
            activeTabId: rootTabId,
          }
        }

        return {
          ...current,
          tabs,
          primary: group.id === 'primary' ? nextGroup : current.primary,
          secondary:
            group.id === 'secondary' ? nextSecondary : current.secondary,
        }
      })
    },
    [fileTreeData, project?.rootDocId, setState]
  )

  const closeOtherTabs = useCallback(
    (tabId: string) => {
      setState(current => {
        const group = findGroupForTab(current, tabId)
        if (!group) return current
        const retainedTabIds = new Set([
          tabId,
          ...(group.id === 'primary'
            ? (current.secondary?.tabIds ?? [])
            : current.primary.tabIds),
        ])
        const nextGroup = {
          ...group,
          tabIds: [tabId],
          activeTabId: tabId,
        }
        return {
          ...current,
          tabs: current.tabs.filter(item =>
            retainedTabIds.has(getWorkspaceTabId(item))
          ),
          primary: group.id === 'primary' ? nextGroup : current.primary,
          secondary: group.id === 'secondary' ? nextGroup : current.secondary,
        }
      })
    },
    [setState]
  )

  const openToSide = useCallback(
    (tabId: string) => {
      setState(current => {
        const tab = current.tabs.find(item => getWorkspaceTabId(item) === tabId)
        if (!tab || tab.kind === 'source' || tab.kind === 'composer') {
          return current
        }

        const primaryTabIds = current.primary.tabIds.filter(id => id !== tabId)
        const secondaryTabIds = [
          ...(current.secondary?.tabIds.filter(id => id !== tabId) ?? []),
          tabId,
        ]
        return {
          ...current,
          primary: {
            ...current.primary,
            tabIds: primaryTabIds,
            activeTabId:
              current.primary.activeTabId === tabId
                ? (primaryTabIds[primaryTabIds.length - 1] ?? null)
                : current.primary.activeTabId,
          },
          secondary: {
            id: 'secondary',
            tabIds: secondaryTabIds,
            activeTabId: tabId,
          },
        }
      })
    },
    [setState]
  )

  const closeSecondaryGroup = useCallback(() => {
    setState(current => {
      if (!current.secondary) return current
      return {
        ...current,
        tabs: current.tabs.filter(
          item => !current.secondary?.tabIds.includes(getWorkspaceTabId(item))
        ),
        secondary: null,
      }
    })
  }, [setState])

  const setActiveRightTool = useCallback(
    (tool: RightToolKey) => {
      openRailTab(rightToolToRailTab[tool])
    },
    [openRailTab]
  )

  const activePrimaryTab = useMemo(
    () =>
      state.tabs.find(
        tab => getWorkspaceTabId(tab) === state.primary.activeTabId
      ) ?? null,
    [state.primary.activeTabId, state.tabs]
  )
  const activeSecondaryTab = useMemo(
    () =>
      state.tabs.find(
        tab => getWorkspaceTabId(tab) === state.secondary?.activeTabId
      ) ?? null,
    [state.secondary?.activeTabId, state.tabs]
  )

  const value = useMemo<EditorWorkspaceContextValue>(
    () => ({
      ...state,
      activePrimaryTab,
      activeSecondaryTab,
      openTab,
      activateTab,
      closeTab,
      closeOtherTabs,
      openToSide,
      closeSecondaryGroup,
      setActiveRightTool,
      toggleToolsSidebar: toggleRailPane,
    }),
    [
      state,
      activePrimaryTab,
      activeSecondaryTab,
      openTab,
      activateTab,
      closeTab,
      closeOtherTabs,
      openToSide,
      closeSecondaryGroup,
      setActiveRightTool,
      toggleRailPane,
    ]
  )

  return (
    <EditorWorkspaceContext.Provider value={value}>
      {children}
    </EditorWorkspaceContext.Provider>
  )
}

export function useEditorWorkspaceContext() {
  const context = useContext(EditorWorkspaceContext)
  if (!context) {
    throw new Error(
      'useEditorWorkspaceContext is only available inside EditorWorkspaceProvider'
    )
  }
  return context
}
