import { useTranslation, Trans } from 'react-i18next'
import LinkButton from '@/shared/components/shadcn/link-button'
import ShadcnTooltip from '@/shared/components/shadcn/tooltip'
import MaterialIcon from '@/shared/components/material-icon'
import { FreePlanSubscription } from '../../../../../../types/project/dashboard/subscription'
import * as eventTracking from '../../../../infrastructure/event-tracking'

type FreePlanProps = Pick<FreePlanSubscription, 'featuresPageURL'>

function FreePlan({ featuresPageURL }: FreePlanProps) {
  const { t } = useTranslation()
  const currentPlanLabel = (
    <Trans
      i18nKey="free_plan_label"
      components={{ b: <strong translate="no" /> }}
    />
  )

  const handleClick = () => {
    eventTracking.sendMB('upgrade-button-click', {
      source: 'dashboard-top',
      'project-dashboard-react': 'enabled',
      'is-dashboard-sidebar-hidden': false,
      'is-screen-width-less-than-768px': false,
    })
  }

  return (
    <>
      <span className="current-plan-label tw:md:hidden!">{currentPlanLabel}</span>
      <ShadcnTooltip
        description={t('free_plan_tooltip')}
        id="free-plan"
        overlayProps={{ placement: 'bottom' }}
      >
        <a
          href={featuresPageURL}
          className="current-plan-label tw:hidden! tw:md:inline-block!"
        >
          {currentPlanLabel}&nbsp;
          <MaterialIcon type="info" className="current-plan-label-icon" />
        </a>
      </ShadcnTooltip>{' '}
      <span className="tw:hidden! tw:md:inline-block!">
        <LinkButton
          variant="primary"
          href="/user/subscription/plans"
          onClick={handleClick}
        >
          {t('upgrade')}
        </LinkButton>
      </span>
    </>
  )
}

export default FreePlan
