import { Trans, useTranslation } from 'react-i18next'
import ContactSupport from './contact-support-for-custom-subscription'
import GroupSubscriptionMemberships from './group-subscription-memberships'
import InstitutionMemberships from './institution-memberships'
import FreePlan from './free-plan'
import ManagedPublishers from './managed-publishers'
import PersonalSubscription from './personal-subscription'
import ManagedGroupSubscriptions from './managed-group-subscriptions'
import ManagedInstitutions from './managed-institutions'
import { useSubscriptionDashboardContext } from '../../context/subscription-dashboard-context'
import getMeta from '../../../../utils/meta'
import PremiumFeaturesLink from './premium-features-link'
import OLPageContentCard from '@/shared/components/ol/ol-page-content-card'
import OLRow from '@/shared/components/ol/ol-row'
import OLCol from '@/shared/components/ol/ol-col'
import OLNotification from '@/shared/components/ol/ol-notification'
import WritefullManagedBundleAddOn from './states/active/change-plan/modals/writefull-bundle-management-modal'
import RedirectAlerts from './redirect-alerts'

function SubscriptionDashboard() {
  const { t } = useTranslation()
  const {
    hasDisplayedSubscription,
    hasSubscription,
    hasValidActiveSubscription,
    personalSubscription,
  } = useSubscriptionDashboardContext()

  const hasAiAssistViaWritefull = getMeta('ol-hasAiAssistViaWritefull')
  const fromPlansPage = getMeta('ol-fromPlansPage')
  const hasRedirectedPaymentError = Boolean(
    getMeta('ol-subscriptionPaymentErrorCode')
  )

  return (
    <div className="tw:mx-auto tw:w-full tw:max-w-(--tw-breakpoint-xl) tw:px-3">
      <OLRow>
        <OLCol lg={{ span: 8, offset: 2 }}>
          {fromPlansPage && (
            <OLNotification
              className="tw:mb-4"
              aria-live="polite"
              content={t('you_already_have_a_subscription')}
              type="warning"
            />
          )}
          {hasRedirectedPaymentError && (
            <OLNotification
              className="tw:mb-4"
              aria-live="polite"
              content={
                <Trans
                  i18nKey="payment_error_generic"
                  components={[
                    /* eslint-disable-next-line jsx-a11y/anchor-has-content, react/jsx-key */
                    <a href="/contact" target="_blank" />,
                  ]}
                />
              }
              type="error"
            />
          )}
          <RedirectAlerts />
          <OLPageContentCard>
            <div className="tw:mb-8 tw:border-b tw:border-border tw:pb-4">
              <h1 className="tw:m-0 tw:text-2xl tw:font-semibold tw:tracking-tight">
                {t('your_subscriptions')}
              </h1>
            </div>

            <div>
              <PersonalSubscription />
              <ManagedGroupSubscriptions />
              <ManagedInstitutions />
              <ManagedPublishers />
              <GroupSubscriptionMemberships />
              <InstitutionMemberships />
              {!personalSubscription && hasAiAssistViaWritefull && (
                <div className="tw:mb-4">
                  <h2 className="tw:text-2xl tw:font-semibold tw:tracking-tight">
                    {t('add_ons')}
                  </h2>
                  <WritefullManagedBundleAddOn />
                </div>
              )}
              {hasValidActiveSubscription && (
                <PremiumFeaturesLink subscription={personalSubscription} />
              )}
              {!hasDisplayedSubscription &&
                (hasSubscription ? <ContactSupport /> : <FreePlan />)}
            </div>
          </OLPageContentCard>
        </OLCol>
      </OLRow>
    </div>
  )
}

export default SubscriptionDashboard
