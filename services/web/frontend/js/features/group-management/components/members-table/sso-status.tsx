import { useTranslation } from 'react-i18next'
import getMeta from '@/utils/meta'
import { User } from '../../../../../../types/group-management/user'
import AppIcon from '@/shared/components/app-icon'
import { Badge } from '@/shared/components/ui/badge'

type SSOStatusProps = {
  user: User
}

export default function SSOStatus({ user }: SSOStatusProps) {
  const groupId = getMeta('ol-groupId')

  if (user.invite) {
    return <PendingInvite />
  }

  const linkedSSO = user.enrollment?.sso?.some(sso => sso.groupId === groupId)

  return linkedSSO ? <SSOLinked /> : <SSOUnlinked />
}

function PendingInvite() {
  const { t } = useTranslation()
  return (
    <Badge variant="outline" className="tw:text-muted-foreground">
      <AppIcon
        name="schedule"
        className="tw:text-sm"
        accessibilityLabel={t('pending_invite')}
      />
      {t('sso')}
    </Badge>
  )
}

function SSOLinked() {
  const { t } = useTranslation()
  return (
    <Badge variant="secondary" className="tw:text-(--content-positive)">
      <AppIcon
        name="check"
        className="tw:text-sm"
        accessibilityLabel={t('sso_active')}
      />
      {t('sso')}
    </Badge>
  )
}

function SSOUnlinked() {
  const { t } = useTranslation()
  return (
    <Badge variant="destructive">
      <AppIcon
        name="close"
        className="tw:text-sm"
        accessibilityLabel={t('sso_not_active')}
      />
      {t('sso')}
    </Badge>
  )
}
