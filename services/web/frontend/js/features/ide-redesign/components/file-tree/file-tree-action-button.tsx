import Tooltip from '@/shared/components/shadcn/tooltip'
import AppIcon, {
  AppIconName,
} from '@/shared/components/app-icon'
import React from 'react'

export default function FileTreeActionButton({
  id,
  description,
  onClick,
  iconType,
}: {
  id: string
  description: string
  onClick: () => void
  iconType: AppIconName
}) {
  return (
    <Tooltip
      id={id}
      description={description}
      overlayProps={{ placement: 'bottom' }}
    >
      <button
        className="file-tree-toolbar-action-button tw:border-0 tw:bg-transparent"
        onClick={onClick}
      >
        <AppIcon
          name={iconType}
          accessibilityLabel={description}
        />
      </button>
    </Tooltip>
  )
}
