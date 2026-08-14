import { useTranslation } from 'react-i18next'
import OLRow from '@/shared/components/ol/ol-row'
import OLCol from '@/shared/components/ol/ol-col'
import OLPageContentCard from '@/shared/components/ol/ol-page-content-card'
import OLNotification from '@/shared/components/ol/ol-notification'
import OLButton from '@/shared/components/ol/ol-button'

function Canceled() {
  const { t } = useTranslation()

  return (
    <div className="tw:mx-auto tw:w-full tw:max-w-(--tw-breakpoint-xl) tw:px-3">
      <OLRow>
        <OLCol lg={{ span: 8, offset: 2 }}>
          <OLPageContentCard>
            <div className="tw:mb-8 tw:border-b tw:border-border tw:pb-4">
              <h1 className="tw:m-0 tw:text-2xl tw:font-semibold tw:tracking-tight">
                {t('subscription_canceled')}
              </h1>
            </div>
            <OLNotification
              type="info"
              content={
                <p>
                  {t('to_modify_your_subscription_go_to')}&nbsp;
                  <a href="/user/subscription" rel="noopener noreferrer">
                    {t('manage_subscription')}.
                  </a>
                </p>
              }
            />
            <p>
              <OLButton href="/project" rel="noopener noreferrer">
                {t('back_to_your_projects')}
              </OLButton>
            </p>
          </OLPageContentCard>
        </OLCol>
      </OLRow>
    </div>
  )
}

export default Canceled
