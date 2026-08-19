import React from 'react'
import classnames from 'classnames'
import type { ConnectionStatus } from './types'
import { Badge } from '@/shared/components/ui/badge'
import Button from '@/shared/components/shadcn/button'
import OLNotification from '@/shared/components/ol/ol-notification'
import AppIcon, { type AppIconName } from '@/shared/components/app-icon'
import { useTranslation } from 'react-i18next'

const statusStyles = {
  connected: {
    variant: 'secondary' as const,
    className: 'tw:text-(--content-positive)',
  },
  connecting: {
    variant: 'outline' as const,
    className: 'tw:text-(--content-warning)',
  },
  disconnected: {
    variant: 'destructive' as const,
    className: undefined,
  },
}

export const ConnectionBadge = ({ state }: { state: ConnectionStatus }) => {
  const { t } = useTranslation()
  const statusStyle = statusStyles[state]

  return (
    <Badge
      variant={statusStyle.variant}
      className={classnames('tw:h-6 tw:px-2.5', statusStyle.className)}
    >
      {t(`socket_diagnostics_status_${state}`)}
    </Badge>
  )
}

export const DiagnosticItem = ({
  icon,
  label,
  value,
  type,
}: {
  icon: AppIconName
  label: string
  value: React.ReactNode
  type?: 'success' | 'danger'
}) => (
  <div
    className={classnames(
      'tw:min-w-0 tw:py-2',
      type === 'success' && 'tw:text-(--content-positive)',
      type === 'danger' && 'tw:text-destructive'
    )}
  >
    <div className="tw:flex tw:items-center tw:gap-2 tw:font-medium">
      <AppIcon name={icon} />
      <span>{label}</span>
    </div>
    <div className="tw:break-words tw:text-sm tw:text-muted-foreground">
      {value}
    </div>
  </div>
)

export function ErrorAlert({ message }: { message: string }) {
  return <OLNotification type="error" content={message} className="tw:mt-3" />
}

export function ActionButton({
  label,
  icon,
  onClick,
  disabled,
  variant = 'primary',
}: {
  label: string
  icon: AppIconName
  onClick: () => void
  disabled?: boolean
  variant?: 'primary' | 'secondary'
}) {
  return (
    <Button
      onClick={onClick}
      disabled={disabled}
      variant={variant}
      className="tw:flex tw:items-center"
    >
      <AppIcon className="tw:me-2" name={icon} />
      <span>{label}</span>
    </Button>
  )
}
