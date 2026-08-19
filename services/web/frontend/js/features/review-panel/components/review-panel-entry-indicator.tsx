import { memo, MouseEventHandler } from 'react'
import AppIcon, { type AppIconName } from '@/shared/components/app-icon'

export const EntryIndicator = memo<{
  handleMouseEnter?: MouseEventHandler<HTMLDivElement>
  handleMouseLeave?: MouseEventHandler<HTMLDivElement>
  handleMouseDown?: MouseEventHandler<HTMLDivElement>
  type: AppIconName
}>(function EntryIndicator({
  handleMouseEnter,
  handleMouseLeave,
  handleMouseDown,
  type,
}) {
  return (
    <div
      className="review-panel-entry-indicator"
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onMouseDown={handleMouseDown} // Using onMouseDown rather than onClick to guarantee that it fires before onFocus
      role="button"
      tabIndex={0}
    >
      <AppIcon name={type} className="review-panel-entry-icon" />
    </div>
  )
})
