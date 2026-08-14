import { Panel } from 'react-resizable-panels'
import { useRailContext } from '../../contexts/rail-context'
import classNames from 'classnames'
import { useCallback, useMemo } from 'react'
import usePreviousValue from '@/shared/hooks/use-previous-value'
import { HistorySidebar } from '@/features/ide-react/components/history-sidebar'
import { RailElement } from '../../utils/rail-types'
import { shouldIncludeElement } from '../../utils/rail-utils'
import { TabsContent } from '@/shared/components/shadcn/tabs'

export default function RailPanel({
  isPanelOpen,
  isHistoryView,
  railTabs,
}: {
  isPanelOpen: boolean
  isHistoryView: boolean
  railTabs: RailElement[]
}) {
  const { selectedTab, panelRef, handlePaneExpand, handlePaneCollapse } =
    useRailContext()

  const prevTab = usePreviousValue(selectedTab)

  const minimumPanelSize = useMemo(() => {
    if (
      selectedTab === 'agent' ||
      selectedTab === 'chat' ||
      selectedTab === 'schema-panel' ||
      selectedTab === 'integrations'
    ) {
      return 24
    }

    if (
      selectedTab === 'review-panel' ||
      selectedTab === 'full-project-search'
    ) {
      return 20
    }

    return 5
  }, [selectedTab])

  const tabHasChanged = useMemo(() => {
    return prevTab !== selectedTab
  }, [prevTab, selectedTab])

  const onCollapse = useCallback(() => {
    if (!tabHasChanged) {
      handlePaneCollapse()
    }
  }, [tabHasChanged, handlePaneCollapse])

  return (
    <Panel
      id={`ide-redesign-sidebar-panel-${isHistoryView ? 'file-tree' : selectedTab}`}
      className={classNames({ hidden: isPanelOpen })}
      order={1}
      defaultSize={selectedTab === 'workbench' ? 20 : Math.max(15, minimumPanelSize)}
      minSize={minimumPanelSize}
      maxSize={80}
      ref={panelRef}
      collapsible
      onCollapse={onCollapse}
      onExpand={handlePaneExpand}
    >
      {isHistoryView && <HistorySidebar />}
      <div
        className={classNames('ide-rail-content', {
          hidden: isHistoryView,
        })}
      >
        <div className="ide-rail-tab-content">
          {railTabs
            .filter(shouldIncludeElement)
            .map(({ key, component, mountOnFirstLoad }) => (
              <TabsContent
                value={key}
                key={key}
                mountOnEnter={!mountOnFirstLoad}
                className="tw:h-full tw:min-h-0"
              >
                {component}
              </TabsContent>
            ))}
        </div>
      </div>
    </Panel>
  )
}
