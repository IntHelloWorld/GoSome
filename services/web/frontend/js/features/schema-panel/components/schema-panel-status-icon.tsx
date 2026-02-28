import React, { memo } from 'react'
import classnames from 'classnames'

export type SyncStatus = 'empty' | 'unsynced' | 'synced' | 'edited' | 'generating' | 'error'

interface SchemaPanelStatusIconProps {
  status: SyncStatus
  size?: number // default 16
  className?: string
  onClick?: () => void
}


const STATUS_DESCRIPTIONS: Record<SyncStatus, string> = {
  empty: 'No summary yet',
  unsynced: 'Summary out of sync with document',
  synced: 'Summary is up to date',
  edited: 'Summary has been edited',
  generating: 'Generating summary...',
  error: 'Error - click to retry',
}

const STATUS_COLORS: Record<SyncStatus, string> = {
  empty: '#9CA3AF',
  unsynced: '#F59E0B',
  synced: '#10B981',
  edited: '#3B82F6',
  generating: '#3B82F6',
  error: '#EF4444',
}

const SchemaPanelStatusIcon: React.FC<SchemaPanelStatusIconProps> = ({
  status,
  size = 16,
  className,
  onClick,
}) => {

  const renderIcon = () => {
    switch (status) {
      case 'empty':
        return (
          <svg
            width={size}
            height={size}
            viewBox="0 0 16 16"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-label="No summary yet"
          >
            <circle
              cx="8"
              cy="8"
              r="7"
              stroke={STATUS_COLORS[status]}
              strokeWidth="1.5"
              fill="none"
            />
          </svg>
        )

      case 'unsynced':
        return (
          <svg
            width={size}
            height={size}
            viewBox="0 0 16 16"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-label="Summary out of sync with document"
          >
            <circle cx="8" cy="8" r="7" fill={STATUS_COLORS[status]} />
          </svg>
        )

      case 'synced':
        return (
          <svg
            width={size}
            height={size}
            viewBox="0 0 16 16"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-label="Summary is up to date"
          >
            <path
              d="M13 4L5.5 11.5L2 8"
              stroke={STATUS_COLORS[status]}
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
          </svg>
        )

      case 'edited':
        return (
          <svg
            width={size}
            height={size}
            viewBox="0 0 16 16"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-label="Summary has been edited"
          >
            <path
              d="M11.5 2.5L13.5 4.5L5 13H3V11L11.5 2.5Z"
              stroke={STATUS_COLORS[status]}
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
            <path
              d="M9.5 4.5L11.5 6.5"
              stroke={STATUS_COLORS[status]}
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
          </svg>
        )

      case 'generating':
        return (
          <svg
            width={size}
            height={size}
            viewBox="0 0 16 16"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-label="Generating summary..."
            className="schema-panel-status-icon--spinning"
          >
            <circle
              cx="8"
              cy="8"
              r="7"
              stroke={`${STATUS_COLORS[status]}40`}
              strokeWidth="1.5"
              fill="none"
            />
            <path
              d="M8 1A7 7 0 0 1 15 8"
              stroke={STATUS_COLORS[status]}
              strokeWidth="1.5"
              strokeLinecap="round"
              fill="none"
            />
          </svg>
        )

      case 'error':
        return (
          <svg
            width={size}
            height={size}
            viewBox="0 0 16 16"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-label="Error - click to retry"
          >
            <circle cx="8" cy="8" r="7" stroke={STATUS_COLORS[status]} strokeWidth="1.5" fill="none" />
            <path
              d="M8 4V9"
              stroke={STATUS_COLORS[status]}
              strokeWidth="1.5"
              strokeLinecap="round"
              fill="none"
            />
            <circle cx="8" cy="12" r="0.75" fill={STATUS_COLORS[status]} />
          </svg>
        )

      default:
        return null
    }
  }

  return (
    <span
      className={classnames('schema-panel-status-icon', className)}
      title={STATUS_DESCRIPTIONS[status]}
      role="img"
      aria-label={STATUS_DESCRIPTIONS[status]}
      onClick={onClick}
      style={onClick ? { cursor: 'pointer' } : undefined}
    >
      {renderIcon()}
    </span>
  )

}

export default memo(SchemaPanelStatusIcon)
