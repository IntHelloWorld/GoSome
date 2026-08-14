import { useEffect, useRef } from 'react'
import {
  ShadcnModal,
  ShadcnModalBody,
  ShadcnModalFooter,
  ShadcnModalHeader,
  ShadcnModalTitle,
} from '@/shared/components/shadcn/modal'

type OLModalProps = React.PropsWithChildren<{
  animation?: boolean
  backdrop?: boolean | 'static'
  backdropClassName?: string
  centered?: boolean
  className?: string
  id?: string
  keyboard?: boolean
  onExited?: () => void
  size?: 'sm' | 'lg'
  onHide: () => void
  show?: boolean
  style?: React.CSSProperties
  clickOutsideDeactivates?: boolean
  escapeDeactivates?: boolean
  initialFocus?: false
  returnFocusOnDeactivate?: boolean
  'aria-describedby'?: string
  'aria-labelledby'?: string
  'data-testid'?: string
}>

type OLModalHeaderProps = React.ComponentProps<typeof ShadcnModalHeader> & {
  closeButton?: boolean
}

export function OLModal({
  show = false,
  onHide,
  returnFocusOnDeactivate = true,
  escapeDeactivates: _escapeDeactivates = false,
  clickOutsideDeactivates = true,
  initialFocus,
  animation: _animation,
  backdrop = true,
  centered: _centered,
  keyboard = true,
  onExited,
  ...props
}: OLModalProps) {
  const wasShown = useRef(show)

  useEffect(() => {
    if (wasShown.current && !show) {
      onExited?.()
    }
    wasShown.current = show
  }, [onExited, show])

  return (
    <ShadcnModal
      closeOnEscape={keyboard}
      closeOnInteractOutside={
        backdrop !== 'static' && clickOutsideDeactivates !== false
      }
      modal={backdrop !== false}
      onHide={onHide}
      preventAutoFocus={initialFocus === false}
      restoreFocus={returnFocusOnDeactivate !== false}
      show={show}
      showBackdrop={backdrop !== false}
      {...props}
    />
  )
}

export function OLModalHeader(props: OLModalHeaderProps) {
  return <ShadcnModalHeader {...props} />
}

export function OLModalTitle(
  props: React.ComponentProps<typeof ShadcnModalTitle>
) {
  return <ShadcnModalTitle {...props} />
}

export function OLModalBody(
  props: React.ComponentProps<typeof ShadcnModalBody>
) {
  return <ShadcnModalBody {...props} />
}

export function OLModalFooter(
  props: React.ComponentProps<typeof ShadcnModalFooter>
) {
  return <ShadcnModalFooter {...props} />
}
