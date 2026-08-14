import {
  ShadcnModal,
  ShadcnModalBody,
  ShadcnModalHeader,
  ShadcnModalTitle,
} from '@/shared/components/shadcn/modal'
import { useTranslation } from 'react-i18next'
import { SettingsModalBody } from './settings-modal-body'
import {
  SettingsModalProvider,
  useSettingsModalContext,
} from '../../contexts/settings-modal-context'
import useFocusOnSetting from '../../hooks/use-focus-on-setting'

const SettingsModalWrapper = () => {
  return (
    <SettingsModalProvider>
      <SettingsModal />
    </SettingsModalProvider>
  )
}

const SettingsModal = () => {
  const { t } = useTranslation()
  const { show, setShow, settingsTabs, activeTab, setActiveTab } =
    useSettingsModalContext()

  useFocusOnSetting()

  return (
    <ShadcnModal
      show={show}
      onHide={() => setShow(false)}
      returnFocusElementId="rail-action-btn-settings"
      size="lg"
      backdropClassName={
        activeTab === 'appearance' ? 'tw:bg-transparent' : undefined
      }
    >
      <ShadcnModalHeader>
        <ShadcnModalTitle>{t('settings')}</ShadcnModalTitle>
      </ShadcnModalHeader>
      <ShadcnModalBody className="ide-settings-modal-body tw:min-w-0 tw:p-0">
        <SettingsModalBody
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          settingsTabs={settingsTabs}
        />
      </ShadcnModalBody>
    </ShadcnModal>
  )
}

export default SettingsModalWrapper
