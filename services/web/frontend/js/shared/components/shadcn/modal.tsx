import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { XIcon } from 'lucide-react'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/components/ui/dialog'
import { Button } from '@/shared/components/ui/button'
import { cn } from '@/lib/utils'

type ShadcnModalProps = React.PropsWithChildren<
  Omit<
    React.ComponentPropsWithoutRef<typeof DialogContent>,
    | 'children'
    | 'onCloseAutoFocus'
    | 'onEscapeKeyDown'
    | 'onInteractOutside'
    | 'onOpenAutoFocus'
    | 'overlayClassName'
    | 'showOverlay'
  > & {
    backdropClassName?: string
    closeOnEscape?: boolean
    closeOnInteractOutside?: boolean
    initialFocusElementId?: string
    modal?: boolean
    onHide: () => void
    preventAutoFocus?: boolean
    restoreFocus?: boolean
    returnFocusElementId?: string
    show?: boolean
    showBackdrop?: boolean
    size?: 'sm' | 'lg'
  }
>

const sizeClassNames = {
  sm: 'tw:sm:max-w-[300px]',
  lg: 'tw:sm:max-w-[800px]',
} as const

export function ShadcnModal({
  backdropClassName,
  children,
  className,
  closeOnEscape = true,
  closeOnInteractOutside = true,
  initialFocusElementId,
  modal = true,
  onHide,
  preventAutoFocus = false,
  restoreFocus: shouldRestoreFocus = true,
  returnFocusElementId,
  show = false,
  showBackdrop = true,
  size,
  ...contentProps
}: ShadcnModalProps) {
  const returnFocusElement = useRef<HTMLElement | null>(null)
  const wasShown = useRef(false)

  if (show && !wasShown.current && typeof document !== 'undefined') {
    returnFocusElement.current = document.activeElement as HTMLElement | null
  }

  useEffect(() => {
    wasShown.current = show
  }, [show])

  const restoreFocus = () => {
    const focusTarget = returnFocusElementId
      ? document.getElementById(returnFocusElementId)
      : returnFocusElement.current

    window.requestAnimationFrame(() => {
      focusTarget?.focus()
      returnFocusElement.current = null
    })
  }

  return (
    <Dialog
      modal={modal}
      open={show}
      onOpenChange={open => {
        if (!open) {
          onHide()
        }
      }}
    >
      <DialogContent
        className={cn(size && sizeClassNames[size], className)}
        {...contentProps}
        showCloseButton={false}
        onOpenAutoFocus={event => {
          if (preventAutoFocus || initialFocusElementId) {
            event.preventDefault()
            if (initialFocusElementId) {
              document.getElementById(initialFocusElementId)?.focus()
            }
          }
        }}
        onCloseAutoFocus={event => {
          event.preventDefault()
          if (shouldRestoreFocus) {
            restoreFocus()
          }
        }}
        onEscapeKeyDown={event => {
          if (!closeOnEscape) {
            event.preventDefault()
          }
        }}
        onInteractOutside={event => {
          if (!closeOnInteractOutside) {
            event.preventDefault()
          }
        }}
        overlayClassName={backdropClassName}
        showOverlay={showBackdrop}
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
          <Button
            aria-label={t('close_dialog')}
            className="tw:absolute tw:top-4 tw:right-4"
            size="icon-sm"
            variant="ghost"
          >
            <XIcon />
          </Button>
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

export function ShadcnModalBody(props: React.ComponentProps<'div'>) {
  return <div data-slot="dialog-body" {...props} />
}

export function ShadcnModalFooter(
  props: React.ComponentProps<typeof DialogFooter>
) {
  return <DialogFooter {...props} />
}
