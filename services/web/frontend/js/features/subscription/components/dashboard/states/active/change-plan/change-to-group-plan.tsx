import { useTranslation } from 'react-i18next'
import { useSubscriptionDashboardContext } from '../../../../../context/subscription-dashboard-context'
import OLButton from '@/shared/components/ol/ol-button'
import OLTooltip from '@/shared/components/ol/ol-tooltip'
import isInFreeTrial from '../../../../../util/is-in-free-trial'
import { PaidSubscription } from '../../../../../../../../../types/subscription/dashboard/subscription'
import { Card } from '@/shared/components/ui/card'

export function ChangeToGroupPlan() {
  const { t } = useTranslation()
  const { handleOpenModal, personalSubscription } =
    useSubscriptionDashboardContext()

  // TODO: Better way to get PaidSubscription/trialEndsAt
  const subscription =
    personalSubscription && 'payment' in personalSubscription
      ? (personalSubscription as PaidSubscription)
      : null
  const isInTrial = isInFreeTrial(subscription?.payment?.trialEndsAt)

  const handleClick = () => {
    handleOpenModal('change-to-group')
  }

  return (
    <Card className="tw:mt-3 tw:gap-3 tw:bg-muted/50 tw:p-4 tw:text-center">
      <h2 className="tw:m-0 tw:text-xl tw:font-semibold tw:tracking-tight">
        {t('looking_multiple_licenses')}
      </h2>
      <p className="tw:m-0">{t('reduce_costs_group_licenses')}</p>
      {!subscription?.payment?.isEligibleForGroupPlan ? (
        <>
          <OLTooltip
            id="disabled-change-to-group-plan"
            description={
              isInTrial
                ? t('sorry_you_can_only_change_to_group_from_trial_via_support')
                : t('sorry_you_can_only_change_to_group_via_support')
            }
            overlayProps={{ placement: 'top' }}
          >
            <div>
              <OLButton variant="primary" disabled>
                {t('change_to_group_plan')}
              </OLButton>
            </div>
          </OLTooltip>
        </>
      ) : (
        <OLButton variant="primary" onClick={handleClick}>
          {t('change_to_group_plan')}
        </OLButton>
      )}
    </Card>
  )
}
