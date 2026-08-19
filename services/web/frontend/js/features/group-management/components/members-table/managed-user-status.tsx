import { useTranslation } from 'react-i18next'
import { User } from '../../../../../../types/group-management/user'
import AppIcon from '@/shared/components/app-icon'
import { Badge } from '@/shared/components/ui/badge'

type ManagedUserStatusProps = {
  user: User
}
export default function ManagedUserStatus({ user }: ManagedUserStatusProps) {
  const { t } = useTranslation()
  const managedUserInvite = (
    <Badge variant="outline" className="tw:text-muted-foreground">
      <AppIcon
        name="schedule"
        className="tw:text-sm"
        accessibilityLabel={t('pending_invite')}
      />
      {t('managed')}
    </Badge>
  )

  const managedUserAccepted = (
    <Badge variant="secondary" className="tw:text-(--content-positive)">
      <AppIcon
        name="check"
        className="tw:text-sm"
        accessibilityLabel={t('managed')}
      />
      {t('managed')}
    </Badge>
  )
  const managedUserNotAccepted = (
    <Badge variant="destructive">
      <AppIcon
        name="close"
        className="tw:text-sm"
        accessibilityLabel={t('not_managed')}
      />
      {t('managed')}
    </Badge>
  )

  if (user.invite) {
    return managedUserInvite
  }
  return user.enrollment?.managedBy
    ? managedUserAccepted
    : managedUserNotAccepted
}
