import SecuritySection from '@/features/settings/components/security-section'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import getMeta from '../../../utils/meta'
import EmailsSection from './emails-section'
import AccountInfoSection from './account-info-section'
import ManagedAccountAlert from './managed-account-alert'
import PasswordSection from './password-section'
import LinkingSection from './linking-section'
import BetaProgramSection from './beta-program-section'
import LabsProgramSection from './labs-program-section'
import SessionsSection from './sessions-section'
import NewsletterSection from './newsletter-section'
import LeaveSection from './leave-section'
import * as eventTracking from '../../../infrastructure/event-tracking'
import { UserProvider } from '../../../shared/context/user-context'
import { SSOProvider } from '../context/sso-context'
import useWaitForI18n from '../../../shared/hooks/use-wait-for-i18n'
import useScrollToIdOnLoad from '../../../shared/hooks/use-scroll-to-id-on-load'
import { SSOAlert } from './emails/sso-alert'
import PageContentCard from '@/shared/components/shadcn/page-content-card'
import { isSplitTestEnabled } from '@/utils/splitTestUtils'
import NotificationsSection from './notifications-section'

function SettingsPageRoot() {
  const { isReady } = useWaitForI18n()
  useScrollToIdOnLoad()

  useEffect(() => {
    eventTracking.sendMB('settings-view')
  }, [])

  return (
    <div className="tw:mx-auto tw:w-full tw:max-w-6xl tw:px-4">
      {isReady ? <SettingsPageContent /> : null}
    </div>
  )
}

function SettingsPageContent() {
  const { t } = useTranslation()
  const { isOverleaf, labsEnabled } = getMeta('ol-ExposedSettings')
  const inNotificationsSplitTest = isSplitTestEnabled('email-notifications')
  return (
    <UserProvider>
      <PageContentCard className="tw:[&_h3]:mt-0 tw:[&_h3]:text-lg tw:[&_h3]:font-semibold tw:[&_h3]:tracking-tight">
        <div className="tw:border-b tw:border-border tw:pb-4">
          <h1 className="tw:m-0 tw:text-2xl tw:font-semibold tw:tracking-tight">
            {t('account_settings')}
          </h1>
        </div>
        <div className="tw:mt-6 tw:space-y-6">
          <ManagedAccountAlert />
          <EmailsSection />
          <SSOAlert />
          <div className="tw:grid tw:grid-cols-1 tw:gap-8 tw:lg:grid-cols-11">
            <div className="tw:lg:col-span-5">
              <AccountInfoSection />
            </div>
            <div className="tw:lg:col-span-5 tw:lg:col-start-7">
              <PasswordSection />
            </div>
          </div>
          <hr />
          <SecuritySection />
          <SSOProvider>
            <LinkingSection />
          </SSOProvider>
          {isOverleaf ? (
            <>
              <BetaProgramSection />
              <hr />
            </>
          ) : null}
          {labsEnabled ? (
            <>
              <LabsProgramSection />
            </>
          ) : null}
          <SessionsSection />
          {isOverleaf ? (
            <>
              <hr />
              {inNotificationsSplitTest ? (
                <NotificationsSection />
              ) : (
                <NewsletterSection />
              )}
              <hr />
              <LeaveSection />
            </>
          ) : null}
        </div>
      </PageContentCard>
    </UserProvider>
  )
}

export default SettingsPageRoot
