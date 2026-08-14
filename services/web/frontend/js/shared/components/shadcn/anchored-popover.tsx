import { useMemo } from 'react'
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
  PopoverHeader,
} from '@/shared/components/ui/popover'

export type PopoverPlacement =
  | 'top'
  | 'top-start'
  | 'top-end'
  | 'right'
  | 'right-start'
  | 'right-end'
  | 'bottom'
  | 'bottom-start'
  | 'bottom-end'
  | 'left'
  | 'left-start'
  | 'left-end'

export function AnchoredPopover({
  children,
  className,
  onOpenChange,
  open,
  placement = 'bottom',
  target,
}: React.PropsWithChildren<{
  className?: string
  onOpenChange?: (open: boolean) => void
  open: boolean
  placement?: PopoverPlacement
  target: HTMLElement | null
}>) {
  const virtualRef = useMemo(() => ({ current: target }), [target])
  const [side, alignment] = placement.split('-') as [
    'top' | 'right' | 'bottom' | 'left',
    'start' | 'end' | undefined,
  ]

  if (!open || !target) return null

  return (
    <Popover modal={false} open={open} onOpenChange={onOpenChange}>
      <PopoverAnchor virtualRef={virtualRef} />
      <PopoverContent
        align={alignment ?? 'center'}
        className={className}
        side={side}
      >
        {children}
      </PopoverContent>
    </Popover>
  )
}

export { PopoverHeader as AnchoredPopoverHeader }

export function AnchoredPopoverBody(props: React.ComponentProps<'div'>) {
  return <div data-slot="popover-body" {...props} />
}
