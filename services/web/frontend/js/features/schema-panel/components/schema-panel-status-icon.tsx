import React, { memo, useCallback, useMemo } from 'react'
import classnames from 'classnames'
import AppIcon, { type AppIconName } from '@/shared/components/app-icon'
import type { ComposerSummarySyncStatus as SyncStatus } from '@/features/composer/types/composer-summary'
import { useTranslation } from 'react-i18next'
import { Button } from '@/shared/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/shared/components/ui/dropdown-menu'

type DisplayStatus = SyncStatus | 'generating' | 'error'

export type SyncStatusValue = Exclude<SyncStatus, 'empty'>

interface SchemaPanelStatusIconProps {
  status: DisplayStatus
  size?: number
  className?: string
  onClick?: () => void
  onStatusChange?: (status: SyncStatusValue) => void
  canChangeStatus?: boolean
  allowedStatuses?: SyncStatusValue[]
}

const STATUS_CONFIG: Record<
  DisplayStatus,
  { icon: AppIconName; colorClass: string; descriptionKey: string }
> = {
  empty: {
    icon: 'radio_button_unchecked',
    colorClass: 'schema-panel-status-icon--empty',
    descriptionKey: 'schema_panel_status_empty_description',
  },
  synced: {
    icon: 'check_circle',
    colorClass: 'schema-panel-status-icon--synced',
    descriptionKey: 'schema_panel_status_synced_description',
  },
  summary_stale: {
    icon: 'arrow_back',
    colorClass: 'schema-panel-status-icon--summary-stale',
    descriptionKey: 'schema_panel_status_summary_stale_description',
  },
  source_stale: {
    icon: 'arrow_forward',
    colorClass: 'schema-panel-status-icon--source-stale',
    descriptionKey: 'schema_panel_status_source_stale_description',
  },
  generating: {
    icon: 'progress_activity',
    colorClass: 'schema-panel-status-icon--generating',
    descriptionKey: 'schema_panel_status_generating_description',
  },
  error: {
    icon: 'error',
    colorClass: 'schema-panel-status-icon--error',
    descriptionKey: 'schema_panel_status_error_description',
  },
}

const CHANGEABLE_STATUSES: {
  value: SyncStatusValue
  icon: AppIconName
  colorClass: string
}[] = [
  {
    value: 'synced',
    icon: 'check_circle',
    colorClass: 'schema-panel-status-icon--synced',
  },
  {
    value: 'source_stale',
    icon: 'arrow_forward',
    colorClass: 'schema-panel-status-icon--source-stale',
  },
  {
    value: 'summary_stale',
    icon: 'arrow_back',
    colorClass: 'schema-panel-status-icon--summary-stale',
  },
]

const SchemaPanelStatusIcon: React.FC<SchemaPanelStatusIconProps> = ({
  status,
  size = 16,
  className,
  onClick,
  onStatusChange,
  canChangeStatus = false,
  allowedStatuses,
}) => {
  const { t } = useTranslation()
  const config = STATUS_CONFIG[status]
  if (!config) return null

  const description = t(config.descriptionKey)
  const handleStatusChange = useCallback(
    (value: string) => onStatusChange?.(value as SyncStatusValue),
    [onStatusChange]
  )
  const filteredStatuses = useMemo(() => {
    if (!allowedStatuses?.length) {
      return CHANGEABLE_STATUSES
    }

    return CHANGEABLE_STATUSES.filter(({ value }) =>
      allowedStatuses.includes(value)
    )
  }, [allowedStatuses])
  const orderedStatuses = useMemo(
    () => [
      ...filteredStatuses.filter(item => item.value !== status),
      ...filteredStatuses.filter(item => item.value === status),
    ],
    [filteredStatuses, status]
  )
  const iconClassName = classnames(
    'schema-panel-status-icon',
    config.colorClass,
    className
  )
  const icon = <AppIcon name={config.icon} size={size} />

  if (canChangeStatus && onStatusChange) {
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            className={classnames(
              iconClassName,
              'schema-panel-status-icon--trigger'
            )}
            title={description}
            aria-label={description}
          >
            {icon}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="center"
          side="top"
          className="schema-panel-status-menu"
        >
          <DropdownMenuRadioGroup
            value={status}
            onValueChange={handleStatusChange}
          >
            {orderedStatuses.map(item => (
              <DropdownMenuRadioItem
                key={item.value}
                value={item.value}
                className={classnames(
                  'schema-panel-status-menu__item',
                  item.colorClass
                )}
                title={t(
                  `schema_panel_status_${item.value.replace('_', '-')}`
                )}
              >
                <AppIcon name={item.icon} aria-hidden="true" />
                <span className="tw:sr-only">
                  {t(
                    `schema_panel_status_${item.value.replace('_', '-')}`
                  )}
                </span>
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    )
  }

  if (onClick) {
    return (
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        className={classnames(
          iconClassName,
          'schema-panel-status-icon--trigger'
        )}
        title={description}
        aria-label={description}
        onClick={onClick}
      >
        {icon}
      </Button>
    )
  }

  return (
    <span
      className={iconClassName}
      title={description}
      role="img"
      aria-label={description}
    >
      {icon}
    </span>
  )
}

export default memo(SchemaPanelStatusIcon)
