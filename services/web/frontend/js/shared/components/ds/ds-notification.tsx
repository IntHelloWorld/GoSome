import type { NotificationProps } from '@/shared/components/notification'
import ShadcnNotification from '@/shared/components/shadcn/notification'

type DSNotificationProps = Pick<
  NotificationProps,
  'content' | 'customIcon' | 'className'
> & {
  type: 'info' | 'error'
}

function DSNotification(props: DSNotificationProps) {
  return <ShadcnNotification {...props} />
}

export default DSNotification
