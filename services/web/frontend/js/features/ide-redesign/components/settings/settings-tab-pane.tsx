import { SettingsTab } from '../../contexts/settings-modal-context'
import SettingsSection from './settings-section'
import { Fragment } from 'react'
import { TabsContent } from '@/shared/components/shadcn/tabs'

export default function SettingsTabPane({ tab }: { tab: SettingsTab }) {
  const { key, sections } = tab
  return (
    <TabsContent value={key} key={key}>
      {sections.map(section => (
        <SettingsSection key={section.key} title={section.title}>
          {section.settings.map(
            ({ key, component, hidden }) =>
              !hidden && <Fragment key={key}>{component}</Fragment>
          )}
        </SettingsSection>
      ))}
    </TabsContent>
  )
}
