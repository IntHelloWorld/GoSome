import { forwardRef } from 'react'
import {
  PopoverContent,
  PopoverHeader,
  PopoverTitle,
} from '@/shared/components/ui/popover'
import { useOLOverlay } from '@/shared/components/ol/ol-overlay'

type OLPopoverProps = Omit<
  React.ComponentPropsWithoutRef<typeof PopoverContent>,
  'title'
> & { title?: React.ReactNode }

const OLPopover = forwardRef<HTMLDivElement, OLPopoverProps>(
  ({ children, title, ...props }, ref) => {
    const { align, collisionPadding, container, rootClose, side, sideOffset } =
      useOLOverlay()

    return (
      <PopoverContent
        ref={ref}
        align={align}
        collisionPadding={collisionPadding}
        container={container}
        onEscapeKeyDown={event => {
          if (!rootClose) event.preventDefault()
        }}
        onInteractOutside={event => {
          if (!rootClose) event.preventDefault()
        }}
        side={side}
        sideOffset={sideOffset}
        {...props}
      >
        {title ? (
          <PopoverHeader>
            <PopoverTitle>{title}</PopoverTitle>
          </PopoverHeader>
        ) : null}
        {children}
      </PopoverContent>
    )
  }
)
OLPopover.displayName = 'OLPopover'

export default OLPopover
