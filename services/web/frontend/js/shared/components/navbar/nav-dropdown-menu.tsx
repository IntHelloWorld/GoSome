import { type ReactNode, useState } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { useDsNavStyle } from '@/features/project-list/components/use-is-ds-nav'
import {
  Dropdown,
  DropdownMenu,
  DropdownToggle,
} from '@/shared/components/shadcn/dropdown-menu'

export default function NavDropdownMenu({
  title,
  className,
  menuClassName,
  children,
  onToggle,
}: {
  title: string
  className?: string
  menuClassName?: string
  children: ReactNode
  onToggle?: (nextShow: boolean) => void
}) {
  const [show, setShow] = useState(false)
  const dsNavStyle = useDsNavStyle()
  const Caret = show ? ChevronUp : ChevronDown
  return (
    <Dropdown
      as="li"
      role="none"
      className={className}
      show={show}
      align="end"
      onToggle={nextShow => {
        setShow(nextShow)
        onToggle?.(nextShow)
      }}
    >
      <DropdownToggle
        role="menuitem"
        className={show ? 'dropdown-toggle show' : 'dropdown-toggle'}
      >
        {title}
        {dsNavStyle && <Caret strokeWidth={3} className="tw:ms-2" />}
      </DropdownToggle>
      <DropdownMenu
        portal={false}
        className={`navbar-dropdown-menu ${menuClassName ?? ''}`}
        aria-label={title}
      >
        {children}
      </DropdownMenu>
    </Dropdown>
  )
}
