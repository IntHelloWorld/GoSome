import { createContext, useContext, useEffect, useMemo, useRef } from 'react'
import { Popover, PopoverAnchor } from '@/shared/components/ui/popover'

export type OLOverlayPlacement =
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

type PopperConfig = {
  modifiers?: Array<{
    name?: string
    options?: { offset?: [number, number] }
  }>
}

type OLOverlayProps = React.PropsWithChildren<{
  container?: unknown
  containerPadding?: number
  onEntered?: () => void
  onHide?: () => void
  placement?: OLOverlayPlacement
  popperConfig?: PopperConfig
  rootClose?: boolean
  show?: boolean
  target?: HTMLElement | null
  transition?: boolean
}>

type OLOverlayContextValue = {
  align: 'start' | 'center' | 'end'
  collisionPadding: number
  container?: HTMLElement
  rootClose: boolean
  side: 'top' | 'right' | 'bottom' | 'left'
  sideOffset: number
}

const OLOverlayContext = createContext<OLOverlayContextValue | null>(null)

export function useOLOverlay() {
  const context = useContext(OLOverlayContext)
  if (!context) {
    throw new Error('OLPopover must be rendered inside OLOverlay')
  }
  return context
}

function OLOverlay({
  children,
  container,
  containerPadding = 8,
  onEntered,
  onHide,
  placement = 'top',
  popperConfig,
  rootClose = false,
  show = false,
  target,
  transition: _transition,
}: OLOverlayProps) {
  const entered = useRef(false)
  const virtualRef = useMemo(() => ({ current: target ?? null }), [target])
  const [side, placementAlign] = placement.split('-') as [
    OLOverlayContextValue['side'],
    'start' | 'end' | undefined,
  ]
  const configuredOffset = popperConfig?.modifiers?.find(
    modifier => modifier.name === 'offset'
  )?.options?.offset
  const portalContainer =
    typeof HTMLElement !== 'undefined' && container instanceof HTMLElement
      ? container
      : undefined

  useEffect(() => {
    if (!show || !target) {
      entered.current = false
      return
    }
    if (entered.current) return

    entered.current = true
    const frame = window.requestAnimationFrame(() => onEntered?.())
    return () => window.cancelAnimationFrame(frame)
  }, [onEntered, show, target])

  if (!show || !target) return null

  return (
    <Popover
      modal={false}
      open={show}
      onOpenChange={open => {
        if (!open && rootClose) onHide?.()
      }}
    >
      <PopoverAnchor virtualRef={virtualRef} />
      <OLOverlayContext.Provider
        value={{
          align: placementAlign ?? 'center',
          collisionPadding: containerPadding,
          container: portalContainer,
          rootClose,
          side,
          sideOffset: configuredOffset?.[1] ?? 8,
        }}
      >
        {children}
      </OLOverlayContext.Provider>
    </Popover>
  )
}

export default OLOverlay
