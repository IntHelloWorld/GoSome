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
  isHistoryView,
  railTabs,
}: {
  isHistoryView: boolean
  railTabs: RailElement[]
}) {
  const {
    selectedTab,
    isOpen,
    panelRef,
    handlePaneExpand,
    handlePaneCollapse,
  } = useRailContext()

  const prevTab = usePreviousValue(selectedTab)

  const minimumPanelSize = useMemo(() => {
    if (
      selectedTab === 'review-panel' ||
      selectedTab === 'full-project-search' ||
      selectedTab === 'schema-panel' ||
      selectedTab === 'chat' ||
      selectedTab === 'integrations'
    ) {
      return 18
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
      className={classNames('editor-right-tools-panel')}
      order={3}
      defaultSize={selectedTab === 'workbench' ? 20 : 18}
      minSize={minimumPanelSize}
      maxSize={80}
      ref={panelRef}
      collapsible
      onCollapse={onCollapse}
      onExpand={handlePaneExpand}
      data-open={isOpen}
    >
      {isHistoryView && selectedTab === 'file-tree' && <HistorySidebar />}
      <div
        className={classNames('ide-rail-content', {
          hidden: isHistoryView && selectedTab === 'file-tree',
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
