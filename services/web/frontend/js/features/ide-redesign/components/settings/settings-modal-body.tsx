import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import MaterialIcon from '@/shared/components/material-icon'
import BetaBadgeIcon from '@/shared/components/beta-badge-icon'
import Tooltip from '@/shared/components/shadcn/tooltip'
import { Tabs, TabsList, TabsTrigger } from '@/shared/components/shadcn/tabs'
import { SettingsEntry } from '../../contexts/settings-modal-context'
import SettingsTabPane from './settings-tab-pane'

export const SettingsModalBody = ({
  activeTab,
  setActiveTab,
  settingsTabs,
}: {
  activeTab: string | null | undefined
  setActiveTab: (tab: string | null | undefined) => void
  settingsTabs: SettingsEntry[]
}) => {
  const selectedTab =
    activeTab ?? settingsTabs.find(entry => !('href' in entry))?.key ?? ''
  const tabListRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const revealActiveTab = () => {
      const tabList = tabListRef.current
      const activeTrigger = tabList?.querySelector<HTMLElement>(
        '[role="tab"][data-state="active"]'
      )

      if (
        !tabList ||
        !activeTrigger ||
        getComputedStyle(tabList).flexDirection !== 'row'
      ) {
        return
      }

      tabList.scrollTo({
        left:
          activeTrigger.offsetLeft -
          (tabList.clientWidth - activeTrigger.offsetWidth) / 2,
      })
    }

    revealActiveTab()
    window.addEventListener('resize', revealActiveTab)
    return () => window.removeEventListener('resize', revealActiveTab)
  }, [selectedTab])

  return (
    <Tabs
      orientation="vertical"
      value={selectedTab}
      onValueChange={setActiveTab}
      id="ide-settings-tabs"
    >
      <div className="tw:flex tw:h-[min(500px,calc(100vh-8rem))] tw:min-w-0 tw:flex-col tw:sm:flex-row">
        <TabsList
          ref={tabListRef}
          variant="line"
          className="ide-settings-tab-nav nav tw:w-[300px] tw:shrink-0 tw:items-stretch tw:justify-start tw:rounded-none tw:border-r tw:border-border tw:bg-transparent tw:p-2 tw:max-sm:w-full tw:max-sm:flex-row tw:max-sm:border-r-0 tw:max-sm:border-b"
        >
          {settingsTabs.map(entry => (
            <SettingsNavLink entry={entry} key={entry.key} />
          ))}
        </TabsList>
        <div className="ide-settings-tab-content">
          {settingsTabs
            .filter(t => 'sections' in t)
            .map(tab => (
              <SettingsTabPane tab={tab} key={tab.key} />
            ))}
        </div>
      </div>
    </Tabs>
  )
}

const SettingsNavLink = ({ entry }: { entry: SettingsEntry }) => {
  const { t } = useTranslation()

  if ('href' in entry) {
    return (
      <a
        href={entry.href}
        target="_blank"
        rel="noopener"
        className="ide-settings-tab-link"
      >
        <MaterialIcon
          className="ide-settings-tab-link-icon"
          type={entry.icon}
          unfilled
        />
        <span>{entry.title}</span>
        <div className="ide-settings-tab-link-spacer" />
        <MaterialIcon
          type="open_in_new"
          className="ide-settings-tab-link-external"
        />
      </a>
    )
  } else {
    return (
      <>
        <TabsTrigger
          value={entry.key}
          className="ide-settings-tab-link tw:h-auto tw:flex-none tw:justify-start tw:border-0 tw:px-2 tw:py-2 tw:max-sm:w-auto"
        >
          <MaterialIcon
            className="ide-settings-tab-link-icon"
            type={entry.icon}
            unfilled
          />
          <span>{entry.title}</span>
          <div className="ide-settings-tab-link-spacer" />
          {entry.key === 'project_notifications' && (
            <Tooltip
              id="project-notifications-beta-badge"
              description={t('email_notifications_are_currently_in_beta')}
              overlayProps={{ placement: 'right', delay: 100 }}
            >
              <span>
                <BetaBadgeIcon />
              </span>
            </Tooltip>
          )}
        </TabsTrigger>
      </>
    )
  }
}
