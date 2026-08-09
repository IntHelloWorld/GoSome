import MaterialIcon from '@/shared/components/material-icon'
import type { NotificationProps } from '@/shared/components/notification'
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from '@/shared/components/ui/alert'
import { cn } from '@/lib/utils'

type ShadcnNotificationProps = Pick<
  NotificationProps,
  'ariaLive' | 'className' | 'content' | 'id' | 'title' | 'type'
>

const notificationPresentation = {
  error: { icon: 'error', variant: 'destructive' },
  info: { icon: 'info', variant: 'default' },
  success: { icon: 'check_circle', variant: 'success' },
  warning: { icon: 'warning', variant: 'default' },
  offer: { icon: 'campaign', variant: 'default' },
} as const

function ShadcnNotification({
  ariaLive = 'off',
  className,
  content,
  id,
  title,
  type,
}: ShadcnNotificationProps) {
  const presentation = notificationPresentation[type]

  return (
    <Alert
      aria-live={ariaLive}
      className={cn('tw-flex tw-items-start tw-gap-3', className)}
      id={id}
      variant={presentation.variant}
    >
      <MaterialIcon className="tw-shrink-0" type={presentation.icon} />
      <div className="tw-min-w-0 tw-flex-1">
        {title ? <AlertTitle>{title}</AlertTitle> : null}
        <AlertDescription>{content}</AlertDescription>
      </div>
    </Alert>
  )
}

export default ShadcnNotification
