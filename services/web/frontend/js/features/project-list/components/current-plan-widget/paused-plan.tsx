import { Trans, useTranslation } from 'react-i18next'
import ShadcnTooltip from '@/shared/components/shadcn/tooltip'
import MaterialIcon from '@/shared/components/material-icon'

type PausedPlanProps = {
  subscriptionPageUrl: string
}

function PausedPlan({ subscriptionPageUrl }: PausedPlanProps) {
  const { t } = useTranslation()
  const currentPlanLabel = (
    <Trans
      i18nKey="your_premium_plan_is_paused"
      components={[
        // eslint-disable-next-line react/jsx-key
        <strong translate="no" />,
      ]}
    />
  )

  return (
    <>
      <span className="current-plan-label tw:md:hidden!">{currentPlanLabel}</span>
      <ShadcnTooltip
        description={t('click_to_unpause')}
        id="individual-plan"
        overlayProps={{ placement: 'bottom' }}
      >
        <a
          href={subscriptionPageUrl}
          className="current-plan-label tw:hidden! tw:md:inline-block!"
        >
          {currentPlanLabel}&nbsp;
          <MaterialIcon type="info" className="current-plan-label-icon" />
        </a>
      </ShadcnTooltip>
    </>
  )
}

export default PausedPlan
