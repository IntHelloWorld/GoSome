import { FC, RefObject, useCallback, useEffect, useMemo, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { useLayoutContext } from '@/shared/context/layout-context'
import { RailTabKey, useRailContext } from '../../contexts/rail-context'
import FileTreeOutlinePanel from '../file-tree/file-tree-outline-panel'
import { ChatIndicator, ChatPane } from '../chat/chat'
import getMeta from '@/utils/meta'
import IntegrationsPanel from '../integrations-panel/integrations-panel'
import { useChatContext } from '@/features/chat/context/chat-context'
import { useEditorAnalytics } from '@/shared/hooks/use-editor-analytics'
import {
  FullProjectSearchPanel,
  hasFullProjectSearch,
} from '../full-project-search-panel'
import { sendSearchEvent } from '@/features/event-tracking/search-events'
import { useProjectContext } from '@/shared/context/project-context'
import { useCommandProvider } from '@/features/ide-react/hooks/use-command-provider'
import RailHelpDropdown from './rail-help-dropdown'
import RailTab from './rail-tab'
import RailActionElement, { RailAction } from './rail-action-element'
import { RailElement } from '../../utils/rail-types'
import RailPanel from './rail-panel'
import RailResizeHandle from './rail-resize-handle'
import RailModals from './rail-modals'
import EditorTourRailTooltip from '../editor-tour/editor-tour-rail-tooltip'
import importOverleafModules from '../../../../../macros/import-overleaf-module.macro'
import EditorTourThemeTooltip from '../editor-tour/editor-tour-theme-tooltip'
import EditorTourGotQuestionsTooltip from '../editor-tour/editor-tour-got-questions'
import { shouldIncludeElement } from '../../utils/rail-utils'
import { useEditorContext } from '@/shared/context/editor-context'
import { Tabs, TabsList } from '@/shared/components/shadcn/tabs'
import { useEditorWorkspaceContext } from '../../contexts/editor-workspace-context'
import useEventListener from '@/shared/hooks/use-event-listener'

const moduleRailEntries = (
  importOverleafModules('railEntries') as {
    import: { default: RailElement }
    path: string
  }[]
).map(({ import: { default: element } }) => element)
const moduleRailPopovers = (
  importOverleafModules('railPopovers') as {
    import: {
      default: {
        key: string
        Component: FC<{ ref: RefObject<HTMLAnchorElement> }>
        ref: RefObject<HTMLAnchorElement>
        hide: boolean | (() => boolean)
      }
    }
    path: string
  }[]
).map(({ import: { default: element } }) => element)

export const RailLayout = () => {
  const { sendEvent } = useEditorAnalytics()
  const { t } = useTranslation()
  const {
    selectedTab,
    openTab,
    isOpen,
    togglePane,
    handlePaneCollapse,
  } = useRailContext()
  const { activePrimaryTab } = useEditorWorkspaceContext()
  const { features } = useProjectContext()
  const { isRestrictedTokenMember } = useEditorContext()
  const gitBridgeEnabled = getMeta('ol-gitBridgeEnabled')
  const { isOverleaf } = getMeta('ol-ExposedSettings')

  const { view, setLeftMenuShown } = useLayoutContext()

  const { markMessagesAsRead } = useChatContext()

  const isHistoryView = view === 'history'
  const isComposerActive = activePrimaryTab?.kind === 'composer'

  const fileTreeRef = useRef<HTMLElement>(null)
  const settingsRef = useRef<HTMLButtonElement>(null)

  const railTabs: RailElement[] = useMemo(
    () => [
      {
        key: 'file-tree',
        icon: 'description',
        title: t('file_tree'),
        component: <FileTreeOutlinePanel />,
        // NOTE: We always need to mount the file tree on first load
        // since it is responsible for opening the initial document.
        mountOnFirstLoad: true,
        ref: fileTreeRef,
      },
      {
        key: 'full-project-search',
        icon: 'search',
        title: t('project_search'),
        component: <FullProjectSearchPanel />,
        hide: !hasFullProjectSearch,
      },
      {
        key: 'integrations',
        icon: 'integration_instructions',
        title: t('integrations'),
        component: <IntegrationsPanel />,
        hide: !isOverleaf && !gitBridgeEnabled,
      },
      {
        key: 'review-panel',
        icon: 'rate_review',
        title: t('review_panel'),
        component: (
          <div
            id="editor-right-review-panel"
            className="editor-right-docked-panel"
          />
        ),
        mountOnFirstLoad: true,
        hide: !features.trackChangesVisible,
        disabled: isComposerActive,
      },
      {
        key: 'schema-panel',
        icon: 'summarize',
        title: t('schema_panel'),
        component: (
          <div
            id="editor-right-schema-panel"
            className="editor-right-docked-panel"
          />
        ),
        mountOnFirstLoad: true,
        hide: !features.schemaPanelVisible,
      },
      {
        key: 'chat',
        icon: 'forum',
        component: <ChatPane />,
        indicator: <ChatIndicator />,
        title: t('chat'),
        hide:
          !getMeta('ol-capabilities')?.includes('chat') ||
          isRestrictedTokenMember,
      },
      ...moduleRailEntries,
    ],
    [
      t,
      features.trackChangesVisible,
      features.schemaPanelVisible,
      isComposerActive,
      view,
      isRestrictedTokenMember,
      isOverleaf,
      gitBridgeEnabled,
    ]
  )

  const railActions: RailAction[] = useMemo(
    () => [
      {
        key: 'support',
        icon: 'help',
        title: t('help'),
        dropdown: <RailHelpDropdown />,
      },
      {
        key: 'settings',
        icon: 'settings',
        title: t('settings'),
        action: () => {
          settingsRef.current?.focus()
          sendEvent('rail-click', { tab: 'settings' })
          setLeftMenuShown(true)
        },
        ref: settingsRef,
      },
    ],
    [setLeftMenuShown, t, sendEvent]
  )

  useCommandProvider(
    () => [
      {
        id: 'open-settings',
        handler: () => {
          setLeftMenuShown(true)
        },
        label: t('settings'),
      },
    ],
    [t, setLeftMenuShown]
  )

  const openRailTab = useCallback(
    (key: string | null) => {
      const tab = railTabs.find(tab => tab.key === key)
      const hidden =
        !tab ||
        (typeof tab.hide === 'function' ? tab.hide() : Boolean(tab.hide))

      if (hidden || tab.disabled) {
        return
      }

      const keyOrDefault = (key ?? 'file-tree') as RailTabKey
      openTab(keyOrDefault)
      sendEvent('rail-click', { tab: keyOrDefault })
      if (keyOrDefault === 'full-project-search') {
        sendSearchEvent('search-open', {
          searchType: 'full-project',
          method: 'button',
          location: 'rail',
        })
      }

      if (keyOrDefault === 'chat') {
        markMessagesAsRead()
      }
    },
    [openTab, railTabs, sendEvent, markMessagesAsRead]
  )

  useEventListener(
    'ui.toggle-review-panel',
    useCallback(() => {
      if (isComposerActive) {
        return
      }

      if (isOpen && selectedTab === 'review-panel') {
        handlePaneCollapse()
      } else {
        openRailTab('review-panel')
      }
    }, [
      handlePaneCollapse,
      isComposerActive,
      isOpen,
      openRailTab,
      selectedTab,
    ])
  )

  useEffect(() => {
    if (isComposerActive && isOpen && selectedTab === 'review-panel') {
      handlePaneCollapse()
    }
  }, [handlePaneCollapse, isComposerActive, isOpen, selectedTab])

  useEffect(() => {
    const validTabKeys = railTabs
      .filter(shouldIncludeElement)
      .map(tab => tab.key)
    if (!validTabKeys.includes(selectedTab) && isOpen) {
      // If the selected tab is no longer valid (e.g. due to permissions changes),
      // switch back to the file tree
      openTab('file-tree')
    }
  }, [railTabs, selectedTab, openTab, isOpen])

  return (
    <Tabs
      orientation="vertical"
      value={selectedTab}
      onValueChange={() => undefined}
      id="ide-rail-tabs"
      className="tw:contents"
    >
      {/* The <Nav> element is a "div" and has a "role="tablist"".
          But it should be identified as a navigation landmark.
          Therefore, we nest them: the parent <nav> is the landmark, and its child gets the "role="tablist"". */}
      <RailResizeHandle />
      <RailPanel isHistoryView={isHistoryView} railTabs={railTabs} />
      <nav
        className="ide-rail editor-right-tools-rail"
        aria-label={t('sidebar')}
      >
        <TabsList className="ide-rail-tabs-nav">
          <div className="ide-rail-tabs-wrapper">
            {railTabs
              .filter(shouldIncludeElement)
              .map(({ icon, key, indicator, title, disabled, ref }) => (
                <RailTab
                  open={isOpen && selectedTab === key}
                  key={key}
                  eventKey={key}
                  icon={icon}
                  indicator={indicator}
                  title={title}
                  disabled={disabled}
                  ref={ref}
                  onClick={() => {
                    if (key === selectedTab && isOpen) {
                      togglePane()
                      sendEvent('rail-click', { tab: key, type: 'toggle' })
                    } else {
                      openRailTab(key)
                    }
                  }}
                />
              ))}
          </div>
          <nav aria-label={t('help_editor_settings')}>
            {railActions.map(action => (
              <RailActionElement
                key={action.key}
                action={action}
                ref={action.ref}
              />
            ))}
          </nav>
        </TabsList>
      </nav>
      <EditorTourRailTooltip target={fileTreeRef.current} />
      <EditorTourThemeTooltip target={settingsRef.current} />
      <EditorTourGotQuestionsTooltip target={settingsRef.current} />
      {moduleRailPopovers
        .filter(shouldIncludeElement)
        .map(({ key, Component, ref }) => (
          <Component key={key} ref={ref} />
        ))}
      <RailModals />
    </Tabs>
  )
}
