import { ReactNode } from 'react'
import { DropdownItem } from '@/shared/components/shadcn/dropdown-menu'

export default function NavDropdownLinkItem({
  href,
  onClick,
  children,
}: {
  href: string
  onClick?: React.MouseEventHandler
  children: ReactNode
}) {
  return (
    <DropdownItem href={href} onClick={onClick}>
      {children}
    </DropdownItem>
  )
}
