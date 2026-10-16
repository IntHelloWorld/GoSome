import Tooltip from '@/shared/components/tooltip'
import { ComponentProps, memo, MouseEventHandler } from 'react'
import OLTooltip from '@/shared/components/ol/ol-tooltip'
import { PreventSelectingEntry } from '@/features/review-panel/components/review-panel-prevent-selecting'
import AppIcon, { type AppIconName } from '@/shared/components/app-icon'
import { Button } from '@/shared/components/ui/button'

const changeActionTooltipProps: Partial<ComponentProps<typeof Tooltip>> = {
  overlayProps: { placement: 'bottom' },
  tooltipProps: { className: 'review-panel-tooltip' },
}

export const ChangeAction = memo<{
  id: string
  label: string
  type: AppIconName
  handleClick: MouseEventHandler<HTMLButtonElement>
}>(function ChangeAction({ id, label, type, handleClick }) {
  return (
    <PreventSelectingEntry>
      <OLTooltip id={id} description={label} {...changeActionTooltipProps}>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          className="review-panel-action-button"
          onClick={handleClick}
          tabIndex={0}
        >
          <AppIcon
            name={type}
            className="review-panel-entry-actions-icon"
            accessibilityLabel={label}
          />
        </Button>
      </OLTooltip>
    </PreventSelectingEntry>
  )
})
