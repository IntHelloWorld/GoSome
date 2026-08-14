import getMeta from '@/utils/meta'
import { useTranslation } from 'react-i18next'
import OLButton from '@/shared/components/ol/ol-button'

export default function AcceptedInvite() {
  const { t } = useTranslation()
  const inviterName = getMeta('ol-inviterName')
  const groupSSOActive = getMeta('ol-groupSSOActive')
  const subscriptionId = getMeta('ol-subscriptionId')

  const doneLink = groupSSOActive
    ? `/subscription/${subscriptionId}/sso_enrollment`
    : '/project'

  return (
    <div className="tw:text-center">
      <p>{t('joined_team', { inviterName })}</p>
      <p>
        <OLButton href={doneLink}>
          {t('done')}
        </OLButton>
      </p>
    </div>
  )
}
