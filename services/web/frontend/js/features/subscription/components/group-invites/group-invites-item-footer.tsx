import { useTranslation } from 'react-i18next'
import type { TeamInvite } from '../../../../../../types/team-invite'
import OLButton from '@/shared/components/ol/ol-button'

type GroupInvitesItemFooterProps = {
  teamInvite: TeamInvite
}

export default function GroupInvitesItemFooter({
  teamInvite,
}: GroupInvitesItemFooterProps) {
  const { t } = useTranslation()

  return (
    <div>
      <p data-cy="group-invites-item-footer-text">
        {t('join_team_explanation')}
      </p>
      <div data-cy="group-invites-item-footer-link">
        <OLButton href={`/subscription/invites/${teamInvite.token}`}>
          {t('view_invitation')}
        </OLButton>
      </div>
    </div>
  )
}
