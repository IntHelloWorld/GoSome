import { useTranslation } from 'react-i18next'
import { User } from '../../../../../../types/group-management/user'
import MaterialIcon from '@/shared/components/material-icon'
import { Badge } from '@/shared/components/ui/badge'

type ManagedUserStatusProps = {
  user: User
}
export default function ManagedUserStatus({ user }: ManagedUserStatusProps) {
  const { t } = useTranslation()
  const managedUserInvite = (
    <Badge variant="outline" className="tw:text-muted-foreground">
      <MaterialIcon
        type="schedule"
        className="tw:text-sm"
        accessibilityLabel={t('pending_invite')}
      />
      {t('managed')}
    </Badge>
  )

  const managedUserAccepted = (
    <Badge variant="secondary" className="tw:text-(--content-positive)">
      <MaterialIcon
        type="check"
        className="tw:text-sm"
        accessibilityLabel={t('managed')}
      />
      {t('managed')}
    </Badge>
  )
  const managedUserNotAccepted = (
    <Badge variant="destructive">
      <MaterialIcon
        type="close"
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
