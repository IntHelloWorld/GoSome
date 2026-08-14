import getMeta from '@/utils/meta'
import { FetchError, postJSON } from '@/infrastructure/fetch-json'
import { useTranslation, Trans } from 'react-i18next'
import { Card, CardContent } from '@/shared/components/ui/card'
import IconButton from '@/shared/components/button/icon-button'
import LegacyButton from '@/shared/components/button/button'
import ShadcnButton from '@/shared/components/shadcn/button'
import UpgradeSubscriptionPlanDetails from './upgrade-subscription-plan-details'
import RequestStatus from '../request-status'
import UpgradeSummary, {
  SubscriptionChange,
} from './upgrade-subscription-upgrade-summary'
import { debugConsole } from '@/utils/debugging'
import { sendMB } from '../../../../infrastructure/event-tracking'
import handleStripePaymentAction from '@/features/subscription/util/handle-stripe-payment-action'
import { useState } from 'react'

function UpgradeSubscription() {
  const { t } = useTranslation()
  const groupName = getMeta('ol-groupName')
  const preview = getMeta('ol-subscriptionChangePreview') as SubscriptionChange
  const isRedirectedPaymentError = Boolean(
    getMeta('ol-subscriptionPaymentErrorCode')
  )
  const [isError, setIsError] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [isSuccess, setIsSuccess] = useState(false)
  const onSubmit = async () => {
    sendMB('flex-upgrade-form', {
      action: 'click-upgrade-button',
    })
    setIsLoading(true)

    try {
      await postJSON('/user/subscription/group/upgrade-subscription')
      sendMB('flex-upgrade-success')
      setIsSuccess(true)
    } catch (error) {
      const { handled } = await handleStripePaymentAction(error as FetchError)
      if (handled) {
        sendMB('flex-upgrade-success')
        setIsSuccess(true)
        return
      }
      debugConsole.error(error)
      sendMB('flex-upgrade-error')
      setIsError(true)
    } finally {
      setIsLoading(false)
    }
  }

  if (isSuccess) {
    return (
      <RequestStatus
        variant="primary"
        icon="check_circle"
        title={t('youve_upgraded_your_plan')}
      />
    )
  }

  if (isRedirectedPaymentError || isError) {
    return (
      <RequestStatus
        variant="danger"
        icon="error"
        title={t('something_went_wrong')}
        content={
          <Trans
            i18nKey="it_looks_like_that_didnt_work_you_can_try_again_or_get_in_touch"
            components={[
              // eslint-disable-next-line jsx-a11y/anchor-has-content, react/jsx-key
              <a
                href="/contact"
                onClick={() => {
                  sendMB('flex-upgrade-form', {
                    action: 'click-get-in-touch-link',
                  })
                }}
              />,
            ]}
          />
        }
      />
    )
  }

  return (
    <div className="tw:mx-auto tw:w-full tw:px-3">
      <div className="tw:mx-auto tw:w-full tw:xl:w-2/3">
        <div
          className="tw:mb-6 tw:flex tw:items-center tw:gap-4"
          data-testid="group-heading"
        >
          <IconButton
            variant="ghost"
            href="/user/subscription"
            size="lg"
            icon="arrow_back"
            accessibilityLabel={t('back_to_subscription')}
          />
          <h1 className="tw:m-0 tw:break-all tw:text-2xl tw:font-semibold tw:tracking-tight">
            {groupName || t('group_subscription')}
          </h1>
        </div>
        <Card>
          <CardContent className="tw:grid tw:gap-2">
            <h2 className="tw:m-0 tw:text-lg tw:font-semibold tw:tracking-tight">
              {t('upgrade_your_subscription')}
            </h2>
            <p>
              <Trans
                i18nKey="group_plan_upgrade_description"
                values={{
                  currentPlan: preview.change.prevPlan.name,
                  nextPlan: preview.nextInvoice.plan.name,
                }}
                shouldUnescape
                tOptions={{ interpolation: { escapeValue: true } }}
                components={[
                  // eslint-disable-next-line react/jsx-key
                  <strong />,
                  /* eslint-disable-next-line jsx-a11y/anchor-has-content, react/jsx-key */
                  <a href="/contact" />,
                ]}
              />
            </p>
            <div className="tw:mb-2 tw:grid tw:gap-2 tw:md:grid-cols-2">
              <div className="tw:mb-2">
                <UpgradeSubscriptionPlanDetails />
              </div>
              <div>
                <UpgradeSummary subscriptionChange={preview} />
              </div>
            </div>
            <div className="tw:flex tw:items-center tw:justify-end tw:gap-2">
              <a
                href="/user/subscription/group/add-users"
                className="tw:me-auto"
                onClick={() => sendMB('flex-add-users')}
              >
                {t('add_more_licenses_to_my_plan')}
              </a>
              <LegacyButton
                href="/user/subscription"
                variant="secondary"
                disabled={isLoading}
                onClick={() => {
                  sendMB('flex-upgrade-form', {
                    action: 'click-cancel-button',
                  })
                }}
              >
                {t('cancel')}
              </LegacyButton>
              <ShadcnButton
                variant="primary"
                onClick={onSubmit}
                isLoading={isLoading}
              >
                {t('upgrade')}
              </ShadcnButton>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

export default UpgradeSubscription
