import React, { memo, useState, useRef, useEffect, useCallback, useMemo } from 'react'
import classnames from 'classnames'
import AppIcon, { type AppIconName } from '@/shared/components/app-icon'
import type { ComposerSummarySyncStatus as SyncStatus } from '@/features/composer/types/composer-summary'
import { useTranslation } from 'react-i18next'

type DisplayStatus = SyncStatus | 'generating' | 'error'

export type SyncStatusValue = Exclude<SyncStatus, 'empty'>

interface SchemaPanelStatusIconProps {
  status: DisplayStatus
  size?: number // default 16
  className?: string
  onClick?: () => void
  /** When set, clicking the icon opens a dropdown to change status */
  onStatusChange?: (status: SyncStatusValue) => void
  /** Whether the dropdown is available */
  canChangeStatus?: boolean
  /** Restrict which statuses may be chosen from the dropdown */
  allowedStatuses?: SyncStatusValue[]
}

const STATUS_CONFIG: Record<DisplayStatus, { icon: AppIconName; colorClass: string; descriptionKey: string }> = {
  empty: { icon: 'radio_button_unchecked', colorClass: 'schema-panel-status-icon--empty', descriptionKey: 'schema_panel_status_empty_description' },
  synced: { icon: 'check_circle', colorClass: 'schema-panel-status-icon--synced', descriptionKey: 'schema_panel_status_synced_description' },
  summary_stale: { icon: 'arrow_back', colorClass: 'schema-panel-status-icon--summary-stale', descriptionKey: 'schema_panel_status_summary_stale_description' },
  source_stale: { icon: 'arrow_forward', colorClass: 'schema-panel-status-icon--source-stale', descriptionKey: 'schema_panel_status_source_stale_description' },
  generating: { icon: 'progress_activity', colorClass: 'schema-panel-status-icon--generating', descriptionKey: 'schema_panel_status_generating_description' },
  error: { icon: 'error', colorClass: 'schema-panel-status-icon--error', descriptionKey: 'schema_panel_status_error_description' },
}

const CHANGEABLE_STATUSES: { value: SyncStatusValue; icon: AppIconName; colorClass: string }[] = [
  { value: 'synced', icon: 'check_circle', colorClass: 'schema-panel-status-icon--synced' },
  { value: 'source_stale', icon: 'arrow_forward', colorClass: 'schema-panel-status-icon--source-stale' },
  { value: 'summary_stale', icon: 'arrow_back', colorClass: 'schema-panel-status-icon--summary-stale' },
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
  const [dropdownOpen, setDropdownOpen] = useState(false)
  const containerRef = useRef<HTMLSpanElement>(null)

  const config = STATUS_CONFIG[status]
  if (!config) return null
  const description = t(config.descriptionKey)

  const handleIconClick = useCallback((e: React.MouseEvent) => {
    if (canChangeStatus && onStatusChange) {
      e.stopPropagation()
      setDropdownOpen(prev => !prev)
    } else if (onClick) {
      onClick()
    }
  }, [canChangeStatus, onStatusChange, onClick])

  const handleOptionClick = useCallback((value: SyncStatusValue) => {
    onStatusChange?.(value)
    setDropdownOpen(false)
  }, [onStatusChange])

  // Close dropdown on click outside
  useEffect(() => {
    if (!dropdownOpen) return

    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setDropdownOpen(false)
      }
    }

    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [dropdownOpen])

  // Reorder so active status is last (at bottom, matching original icon position)
  const filteredStatuses = useMemo(() => {
    if (!allowedStatuses?.length) {
      return CHANGEABLE_STATUSES
    }

    return CHANGEABLE_STATUSES.filter(({ value }) => allowedStatuses.includes(value))
  }, [allowedStatuses])

  const orderedStatuses = useMemo(() => [
    ...filteredStatuses.filter(s => s.value !== status),
    ...filteredStatuses.filter(s => s.value === status),
  ], [filteredStatuses, status])

  return (
    <span
      ref={containerRef}
      className={classnames('schema-panel-status-icon', config.colorClass, className, {
        'schema-panel-status-icon--clickable': canChangeStatus && onStatusChange,
      })}
      title={description}
      role="img"
      aria-label={description}
      onClick={handleIconClick}
      style={{
        fontSize: `${size}px`,
        position: 'relative',
      }}
    >
      <AppIcon name={config.icon} />
      {dropdownOpen && (
        <span
          className="schema-panel-status-dropdown"
          onClick={e => e.stopPropagation()}
        >
          {orderedStatuses.map(opt => (
            <button
              key={opt.value}
              type="button"
              className={classnames('schema-panel-status-dropdown__item', opt.colorClass, {
                'schema-panel-status-dropdown__item--active': opt.value === status,
              })}
              onClick={(e) => {
                e.stopPropagation()
                handleOptionClick(opt.value)
              }}
              title={t(`schema_panel_status_${opt.value.replace('_', '-')}`)}
            >
              <AppIcon name={opt.icon} />
            </button>
          ))}
        </span>
      )}
    </span>
  )
}

export default memo(SchemaPanelStatusIcon)
