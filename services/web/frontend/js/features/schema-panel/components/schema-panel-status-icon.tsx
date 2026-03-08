import React, { memo } from 'react'
import classnames from 'classnames'
import MaterialIcon from '@/shared/components/material-icon'

export type SyncStatus = 'empty' | 'text_unsynced' | 'summary_unsynced' | 'synced' | 'generating' | 'error'

interface SchemaPanelStatusIconProps {
  status: SyncStatus
  size?: number // default 16
  className?: string
  onClick?: () => void
}

const STATUS_CONFIG: Record<SyncStatus, { icon: string; colorClass: string; description: string }> = {
  empty: { icon: 'radio_button_unchecked', colorClass: 'schema-panel-status-icon--empty', description: 'No summary yet' },
  synced: { icon: 'check_circle', colorClass: 'schema-panel-status-icon--synced', description: 'Summary is up to date' },
  text_unsynced: { icon: 'arrow_back', colorClass: 'schema-panel-status-icon--text-unsynced', description: 'Source text changed, summary may be outdated' },
  summary_unsynced: { icon: 'arrow_forward', colorClass: 'schema-panel-status-icon--summary-unsynced', description: 'Summary edited, document not updated' },
  generating: { icon: 'sync', colorClass: 'schema-panel-status-icon--generating', description: 'Generating summary...' },
  error: { icon: 'error', colorClass: 'schema-panel-status-icon--error', description: 'Error - click to retry' },
}

const SchemaPanelStatusIcon: React.FC<SchemaPanelStatusIconProps> = ({
  status,
  size = 16,
  className,
  onClick,
}) => {
  const config = STATUS_CONFIG[status]
  if (!config) return null

  return (
    <span
      className={classnames('schema-panel-status-icon', config.colorClass, className)}
      title={config.description}
      role="img"
      aria-label={config.description}
      onClick={onClick}
      style={{
        fontSize: `${size}px`,
        ...(onClick ? { cursor: 'pointer' } : {}),
      }}
    >
      <MaterialIcon type={config.icon} />
    </span>
  )
}

export default memo(SchemaPanelStatusIcon)
