import { Trans } from 'react-i18next'
import GroupInvitesItemFooter from './group-invites-item-footer'
import type { TeamInvite } from '../../../../../../types/team-invite'
import OLPageContentCard from '@/shared/components/ol/ol-page-content-card'
import OLRow from '@/shared/components/ol/ol-row'
import OLCol from '@/shared/components/ol/ol-col'

type GroupInvitesItemProps = {
  teamInvite: TeamInvite
}

export default function GroupInvitesItem({
  teamInvite,
}: GroupInvitesItemProps) {
  return (
    <OLRow className="tw:mt-5">
      <OLCol lg={{ span: 8, offset: 2 }} className="tw:text-center">
        <OLPageContentCard>
          <div className="tw:mb-6 tw:border-b tw:border-border tw:pb-4">
            <h2 className="tw:m-0 tw:text-xl tw:font-semibold tw:tracking-tight">
              <Trans
                i18nKey="invited_to_group"
                values={{ inviterName: teamInvite.inviterName }}
                shouldUnescape
                tOptions={{ interpolation: { escapeValue: true } }}
                components={
                  /* eslint-disable-next-line react/jsx-key */
                  [<span className="team-invite-name" />]
                }
              />
            </h2>
          </div>
          <GroupInvitesItemFooter teamInvite={teamInvite} />
        </OLPageContentCard>
      </OLCol>
    </OLRow>
  )
}
