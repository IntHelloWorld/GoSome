import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  CircleAlertIcon,
  CircleCheckIcon,
  InfoIcon,
  MegaphoneIcon,
  TriangleAlertIcon,
  XIcon,
} from 'lucide-react'
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from '@/shared/components/ui/alert'
import { Button } from '@/shared/components/ui/button'
import { cn } from '@/lib/utils'

export type NotificationType =
  | 'info'
  | 'success'
  | 'warning'
  | 'error'
  | 'offer'

export type NotificationProps = {
  action?: React.ReactElement
  ariaLive?: 'polite' | 'off' | 'assertive'
  className?: string
  content: React.ReactNode
  customIcon?: React.ReactElement | null
  iconPlacement?: 'top' | 'center'
  disclaimer?: React.ReactElement | string
  isDismissible?: boolean
  isActionBelowContent?: boolean
  onDismiss?: () => void
  title?: string
  type: NotificationType
  id?: string
}

const notificationPresentation = {
  error: {
    icon: CircleAlertIcon,
    variant: 'destructive' as const,
    className: undefined,
  },
  info: {
    icon: InfoIcon,
    variant: 'default' as const,
    className:
      'tw:border-(--blue-20) tw:bg-(--bg-info-03) tw:[&>svg]:text-(--content-info)',
  },
  success: {
    icon: CircleCheckIcon,
    variant: 'default' as const,
    className:
      'tw:border-(--green-20) tw:bg-(--green-10) tw:[&>svg]:text-(--content-positive)',
  },
  warning: {
    icon: TriangleAlertIcon,
    variant: 'default' as const,
    className:
      'tw:border-(--yellow-20) tw:bg-(--bg-warning-03) tw:[&>svg]:text-(--content-warning)',
  },
  offer: {
    icon: MegaphoneIcon,
    variant: 'default' as const,
    className: 'tw:border-primary/20 tw:bg-primary/5 tw:[&>svg]:text-primary',
  },
}

function Notification({
  action,
  ariaLive = 'off',
  className,
  content,
  customIcon,
  iconPlacement = 'top',
  disclaimer,
  id,
  isActionBelowContent = false,
  isDismissible = false,
  onDismiss,
  title,
  type = 'info',
}: NotificationProps) {
  const { t } = useTranslation()
  const [show, setShow] = useState(true)
  const presentation = notificationPresentation[type]
  const Icon = presentation.icon

  if (!show) return null

  const dismiss = () => {
    setShow(false)
    onDismiss?.()
  }

  return (
    <Alert
      aria-live={ariaLive}
      className={cn(
        presentation.className,
        iconPlacement === 'center' && 'tw:*:[svg]:self-center',
        className
      )}
      id={id}
      variant={presentation.variant}
    >
      {customIcon === null ? null : customIcon ? customIcon : <Icon />}
      {title ? <AlertTitle>{title}</AlertTitle> : null}
      <AlertDescription>
        {content}
        {disclaimer ? (
          <small className="tw:mt-2 tw:block">{disclaimer}</small>
        ) : null}
        {isActionBelowContent && action ? (
          <div className="tw:mt-3">{action}</div>
        ) : null}
      </AlertDescription>
      {!isActionBelowContent && (action || isDismissible) ? (
        <AlertAction className="tw:flex tw:items-center tw:gap-2">
          {action}
          {isDismissible ? (
            <Button
              aria-label={t('close')}
              onClick={dismiss}
              size="icon-sm"
              variant="ghost"
            >
              <XIcon />
            </Button>
          ) : null}
        </AlertAction>
      ) : null}
      {isActionBelowContent && isDismissible ? (
        <AlertAction>
          <Button
            aria-label={t('close')}
            onClick={dismiss}
            size="icon-sm"
            variant="ghost"
          >
            <XIcon />
          </Button>
        </AlertAction>
      ) : null}
    </Alert>
  )
}

export default Notification
