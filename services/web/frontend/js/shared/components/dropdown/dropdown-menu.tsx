import React, { forwardRef } from 'react'
import type {
  DropdownProps,
  DropdownToggleProps,
  DropdownMenuProps,
  DropdownDividerProps,
  DropdownHeaderProps,
} from '@/shared/components/types/dropdown-menu-props'
import {
  Dropdown as FloatingDropdown,
  DropdownDivider as FloatingDropdownDivider,
  DropdownHeader as FloatingDropdownHeader,
  DropdownItem,
  DropdownMenu as FloatingDropdownMenu,
  DropdownToggle as FloatingDropdownToggle,
} from '@/shared/components/shadcn/dropdown-menu'
import { Button } from '@/shared/components/ui/button'
import MaterialIcon from '@/shared/components/material-icon'
import classnames from 'classnames'

function normalizeAlign(align: DropdownProps['align']) {
  if (!align || typeof align === 'string') return align
  return Object.values(align)[0]
}

function normalizeDrop(drop: DropdownProps['drop']) {
  if (drop === 'up-centered') return 'up'
  if (drop === 'down-centered') return 'down'
  return drop
}

export function Dropdown({ align, drop, ...props }: DropdownProps) {
  return (
    <FloatingDropdown
      {...props}
      align={normalizeAlign(align)}
      drop={normalizeDrop(drop)}
    />
  )
}

export { DropdownItem }

export const DropdownToggleCustom = forwardRef<
  HTMLButtonElement,
  React.ButtonHTMLAttributes<HTMLButtonElement>
>(({ children, className, type = 'button', ...props }, ref) => (
  <Button
    ref={ref}
    type={type}
    className={classnames('custom-toggle', className)}
    {...props}
  >
    {children}
    <MaterialIcon type="expand_more" />
  </Button>
))
DropdownToggleCustom.displayName = 'DropdownToggleCustom'

export const DropdownToggle = forwardRef<HTMLElement, DropdownToggleProps>(
  (props, ref) => <FloatingDropdownToggle {...props} ref={ref} />
)
DropdownToggle.displayName = 'DropdownToggle'

export const DropdownMenu = forwardRef<HTMLElement, DropdownMenuProps>(
  ({ as = 'ul', ...props }, ref) => (
    <FloatingDropdownMenu
      as={as}
      portal={false}
      {...props}
      ref={ref}
    />
  )
)
DropdownMenu.displayName = 'DropdownMenu'

export function DropdownDivider({
  as = 'li',
  ...props
}: DropdownDividerProps) {
  return <FloatingDropdownDivider as={as} {...props} />
}

export function DropdownHeader({ as = 'li', ...props }: DropdownHeaderProps) {
  return <FloatingDropdownHeader as={as} {...props} />
}
