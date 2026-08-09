import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import MaterialIcon from '@/shared/components/material-icon'
import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/components/ui/dialog'
import { cn } from '@/lib/utils'

type ShadcnModalProps = React.PropsWithChildren<{
  backdropClassName?: string
  className?: string
  onHide: () => void
  show?: boolean
  size?: 'sm' | 'lg'
}>

const sizeClassNames = {
  sm: 'tw-max-w-[300px]',
  lg: 'tw-max-w-[800px]',
} as const

export function ShadcnModal({
  backdropClassName,
  children,
  className,
  onHide,
  show = false,
  size,
}: ShadcnModalProps) {
  const returnFocusElement = useRef<HTMLElement | null>(null)
  const wasShown = useRef(false)

  if (show && !wasShown.current && typeof document !== 'undefined') {
    returnFocusElement.current = document.activeElement as HTMLElement | null
  }

  useEffect(() => {
    wasShown.current = show
  }, [show])

  return (
    <Dialog
      open={show}
      onOpenChange={open => {
        if (!open) {
          onHide()
        }
      }}
    >
      <DialogContent
        className={cn(
          size ? sizeClassNames[size] : 'tw-max-w-[500px]',
          className
        )}
        onCloseAutoFocus={event => {
          event.preventDefault()
          returnFocusElement.current?.focus()
        }}
        overlayClassName={backdropClassName}
      >
        {children}
      </DialogContent>
    </Dialog>
  )
}

type ShadcnModalHeaderProps = React.HTMLAttributes<HTMLDivElement> & {
  closeButton?: boolean
}

export function ShadcnModalHeader({
  children,
  closeButton = true,
  ...props
}: ShadcnModalHeaderProps) {
  const { t } = useTranslation()

  return (
    <DialogHeader {...props}>
      {children}
      {closeButton ? (
        <DialogClose asChild>
          <button
            type="button"
            aria-label={t('close_dialog')}
            className="tw-inline-flex tw-size-8 tw-shrink-0 tw-items-center tw-justify-center tw-rounded-sm tw-border-0 tw-bg-transparent tw-text-foreground hover:tw-bg-muted focus-visible:tw-outline-none focus-visible:tw-ring-2 focus-visible:tw-ring-ring"
          >
            <MaterialIcon type="close" />
          </button>
        </DialogClose>
      ) : null}
    </DialogHeader>
  )
}

export function ShadcnModalTitle(
  props: React.ComponentProps<typeof DialogTitle>
) {
  return <DialogTitle {...props} />
}

export function ShadcnModalBody(
  props: React.ComponentProps<typeof DialogBody>
) {
  return <DialogBody {...props} />
}

export function ShadcnModalFooter(
  props: React.ComponentProps<typeof DialogFooter>
) {
  return <DialogFooter {...props} />
}
