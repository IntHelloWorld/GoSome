import {
  cloneElement,
  useState,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
} from 'react'
import type { HTMLAttributes } from 'react'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/shared/components/ui/tooltip'

type TooltipSide = 'top' | 'right' | 'bottom' | 'left'

export type ShadcnTooltipProps = {
  children: ReactElement<{
    onClick?: (event: MouseEvent<HTMLElement>) => void
  }>
  description: ReactNode
  hidden?: boolean
  id: string
  overlayProps?: {
    delay?: number | { show: number; hide: number }
    placement?: TooltipSide
    trigger?: string | string[]
  }
  tooltipProps?: Pick<HTMLAttributes<HTMLDivElement>, 'className'>
}

export default function ShadcnTooltip({
  children,
  description,
  hidden = false,
  id,
  overlayProps,
  tooltipProps,
}: ShadcnTooltipProps) {
  const [open, setOpen] = useState(false)
  const delay = overlayProps?.delay
  const delayDuration = typeof delay === 'number' ? delay : (delay?.show ?? 300)

  const trigger = cloneElement(children, {
    onClick: event => {
      children.props.onClick?.(event)
      event.currentTarget.blur()
      setOpen(false)
    },
  })

  return (
    <TooltipProvider delayDuration={delayDuration}>
      <Tooltip
        open={hidden ? false : open}
        onOpenChange={hidden ? undefined : setOpen}
      >
        <TooltipTrigger asChild>{trigger}</TooltipTrigger>
        <TooltipContent
          className={tooltipProps?.className}
          id={`${id}-tooltip`}
          side={overlayProps?.placement ?? 'top'}
        >
          {description}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}
