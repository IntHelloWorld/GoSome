import {
  createContext,
  forwardRef,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react'
import AppIcon, { type AppIconName } from '@/shared/components/app-icon'
import { Button } from '@/shared/components/ui/button'
import {
  DropdownMenu as UiDropdownMenu,
  DropdownMenuContent as UiDropdownMenuContent,
  DropdownMenuItem as UiDropdownMenuItem,
  DropdownMenuLabel as UiDropdownMenuLabel,
  DropdownMenuSeparator as UiDropdownMenuSeparator,
  DropdownMenuTrigger as UiDropdownMenuTrigger,
} from '@/shared/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'

type DropdownAlign = 'start' | 'end'
type DropdownDrop = 'up' | 'start' | 'end' | 'down'

type DropdownContextValue = {
  align: DropdownAlign
  autoClose: boolean | 'inside' | 'outside'
  drop: DropdownDrop
  onSelect?: (eventKey: unknown, event: object) => unknown
  open: boolean
  setOpen: (open: boolean) => void
  unpositioned: boolean
}

const DropdownContext = createContext<DropdownContextValue | null>(null)

function useDropdownContext() {
  const context = useContext(DropdownContext)
  if (!context) {
    throw new Error('Dropdown components must be rendered inside Dropdown')
  }
  return context
}

type DropdownProps = React.PropsWithChildren<
  Omit<React.HTMLAttributes<HTMLElement>, 'onToggle'> & {
    as?: React.ElementType
    align?: DropdownAlign
    autoClose?: boolean | 'inside' | 'outside'
    drop?: DropdownDrop
    onSelect?: (eventKey: any, event: object) => any
    onToggle?: (show: boolean) => void
    show?: boolean
    unpositioned?: boolean
  }
>

export function Dropdown({
  align = 'start',
  as: Component = 'div',
  autoClose = true,
  children,
  drop = 'down',
  onSelect,
  onToggle,
  show,
  unpositioned = false,
  ...props
}: DropdownProps) {
  const [internalOpen, setInternalOpen] = useState(false)
  const unpositionedRootRef = useRef<HTMLElement>(null)
  const open = show ?? internalOpen
  const setOpen = useCallback(
    (nextOpen: boolean) => {
      if (show === undefined) setInternalOpen(nextOpen)
      onToggle?.(nextOpen)
    },
    [onToggle, show]
  )

  useEffect(() => {
    if (!open || !unpositioned) return

    const handlePointerDown = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !unpositionedRootRef.current?.contains(event.target)
      ) {
        setOpen(false)
      }
    }

    document.addEventListener('pointerdown', handlePointerDown, true)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true)
    }
  }, [open, setOpen, unpositioned])

  return (
    <DropdownContext.Provider
      value={{
        align,
        autoClose,
        drop,
        onSelect,
        open,
        setOpen,
        unpositioned,
      }}
    >
      <UiDropdownMenu modal={false} open={open} onOpenChange={setOpen}>
        <Component
          ref={unpositioned ? unpositionedRootRef : undefined}
          {...props}
        >
          {children}
        </Component>
      </UiDropdownMenu>
    </DropdownContext.Provider>
  )
}

export function useDropdownClose() {
  const { setOpen } = useDropdownContext()
  return useCallback(() => setOpen(false), [setOpen])
}

type DropdownToggleProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  as?: React.ElementType
  bsPrefix?: string
  size?: 'sm' | 'lg'
  split?: boolean
  variant?: string
}

export const DropdownToggle = forwardRef<HTMLElement, DropdownToggleProps>(
  (
    {
      as: Component,
      bsPrefix,
      children,
      className,
      size,
      split: _split,
      variant,
      ...props
    },
    ref
  ) => {
    const TriggerComponent = Component ?? 'button'
    const mappedVariant =
      variant === 'danger'
        ? 'destructive'
        : variant === 'link'
          ? 'link'
          : variant === 'secondary'
            ? 'outline'
            : 'default'

    const trigger =
      Component || bsPrefix ? (
        <TriggerComponent
          ref={ref}
          className={cn(bsPrefix, className)}
          {...props}
        >
          {children}
        </TriggerComponent>
      ) : (
        <Button
          ref={ref as React.Ref<HTMLButtonElement>}
          className={className}
          size={size}
          variant={mappedVariant}
          {...props}
        >
          {children}
        </Button>
      )

    return <UiDropdownMenuTrigger asChild>{trigger}</UiDropdownMenuTrigger>
  }
)
DropdownToggle.displayName = 'DropdownToggle'

type DropdownMenuProps = React.HTMLAttributes<HTMLElement> & {
  as?: React.ElementType
  flip?: boolean
  popperConfig?: {
    modifiers?: Array<{
      name: string
      options?: { offset?: [number, number] }
    }>
  }
  portal?: boolean
  renderOnMount?: boolean
}

export const DropdownMenu = forwardRef<HTMLElement, DropdownMenuProps>(
  (
    {
      as: Component = 'div',
      children,
      flip = true,
      popperConfig,
      portal = true,
      renderOnMount,
      ...props
    },
    ref
  ) => {
    const { align, autoClose, drop, open, unpositioned } = useDropdownContext()
    const configuredOffset = popperConfig?.modifiers?.find(
      modifier => modifier.name === 'offset'
    )?.options?.offset
    const side =
      drop === 'up'
        ? 'top'
        : drop === 'start'
          ? 'left'
          : drop === 'end'
            ? 'right'
            : 'bottom'

    if (!open && !renderOnMount) return null

    if (unpositioned) {
      return (
        <Component
          ref={ref}
          {...props}
          className={cn('show', props.className)}
          data-state={open ? 'open' : 'closed'}
          hidden={!open}
        >
          {children}
        </Component>
      )
    }

    return (
      <UiDropdownMenuContent
        align={align}
        alignOffset={configuredOffset?.[0] ?? 0}
        asChild
        avoidCollisions={flip}
        forceMount={renderOnMount ? true : undefined}
        hidden={!open}
        portal={portal}
        onPointerDownOutside={event => {
          if (autoClose === false || autoClose === 'inside') {
            event.preventDefault()
          }
        }}
        side={side}
        sideOffset={configuredOffset?.[1] ?? 4}
      >
        <Component ref={ref} {...props}>
          {children}
        </Component>
      </UiDropdownMenuContent>
    )
  }
)
DropdownMenu.displayName = 'DropdownMenu'

type DropdownItemProps = React.PropsWithChildren<{
  active?: boolean
  as?: React.ElementType
  className?: string
  description?: React.ReactNode
  disabled?: boolean
  download?: boolean | string
  eventKey?: string | number
  form?: string
  href?: string
  leadingIcon?: AppIconName | React.ReactElement
  onClick?: React.MouseEventHandler
  onMouseEnter?: React.MouseEventHandler
  rel?: string
  role?: string
  tabIndex?: number
  target?: string
  trailingIcon?: AppIconName | React.ReactElement
  translate?: React.HTMLAttributes<HTMLElement>['translate']
  type?: 'button' | 'submit' | 'reset'
  variant?: 'default' | 'danger'
  'aria-current'?: React.AriaAttributes['aria-current']
}>

function DropdownItemComponent(
  {
    active,
    as: Component,
    children,
    className,
    description,
    disabled,
    eventKey,
    leadingIcon,
    onClick,
    trailingIcon,
    variant = 'default',
    ...props
  }: DropdownItemProps,
  ref: React.ForwardedRef<HTMLElement>
) {
  const { autoClose, onSelect, setOpen, unpositioned } = useDropdownContext()
  const ItemComponent = Component ?? (props.href ? 'a' : 'button')
  const leading =
    typeof leadingIcon === 'string' ? (
      <AppIcon name={leadingIcon} />
    ) : (
      leadingIcon
    )
  const trailing =
    typeof trailingIcon === 'string' ? (
      <AppIcon name={active ? 'check' : trailingIcon} />
    ) : (
      trailingIcon
    )

  if (unpositioned) {
    return (
      <ItemComponent
        ref={ref}
        aria-current={active || undefined}
        className={cn('dropdown-item tw:w-full tw:text-left', className)}
        disabled={ItemComponent === 'button' ? disabled : undefined}
        onClick={(event: React.MouseEvent<HTMLElement>) => {
          onClick?.(event)
          onSelect?.(eventKey, event)
          if (autoClose === true || autoClose === 'inside') setOpen(false)
        }}
        {...props}
      >
        {leading}
        <div>
          {children}
          {trailing}
          {description ? <span>{description}</span> : null}
        </div>
      </ItemComponent>
    )
  }

  return (
    <UiDropdownMenuItem
      asChild
      disabled={disabled}
      variant={variant === 'danger' ? 'destructive' : 'default'}
      onSelect={event => {
        onSelect?.(eventKey, event)
        if (autoClose === false || autoClose === 'outside') {
          event.preventDefault()
        }
      }}
    >
      <ItemComponent
        ref={ref}
        aria-current={active || undefined}
        className={cn('tw:w-full tw:text-left', className)}
        disabled={ItemComponent === 'button' ? disabled : undefined}
        onClick={onClick}
        {...props}
      >
        {leading}
        <div>
          {children}
          {trailing}
          {description ? <span>{description}</span> : null}
        </div>
      </ItemComponent>
    </UiDropdownMenuItem>
  )
}

function EmptyLeadingIcon() {
  return <span aria-hidden="true" />
}

export const DropdownItem = Object.assign(
  forwardRef<HTMLElement, DropdownItemProps>(DropdownItemComponent),
  { EmptyLeadingIcon }
)

export function DropdownDivider({
  as: Component = 'div',
  className,
  ...props
}: React.HTMLAttributes<HTMLElement> & { as?: React.ElementType }) {
  const { unpositioned } = useDropdownContext()
  if (unpositioned) {
    return (
      <Component
        className={cn('dropdown-divider', className)}
        role="separator"
        {...props}
      />
    )
  }
  return (
    <UiDropdownMenuSeparator asChild>
      <Component className={className} {...props} />
    </UiDropdownMenuSeparator>
  )
}

export function DropdownHeader({
  as: Component = 'div',
  className,
  ...props
}: React.HTMLAttributes<HTMLElement> & { as?: React.ElementType }) {
  const { unpositioned } = useDropdownContext()
  if (unpositioned) {
    return <Component className={cn('dropdown-header', className)} {...props} />
  }
  return (
    <UiDropdownMenuLabel asChild>
      <Component className={className} {...props} />
    </UiDropdownMenuLabel>
  )
}
