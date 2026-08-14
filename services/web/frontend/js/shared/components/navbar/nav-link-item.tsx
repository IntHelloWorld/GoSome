import { ReactNode } from 'react'
import NavItem from '@/shared/components/navbar/nav-item'

export default function NavLinkItem({
  href,
  className,
  onClick,
  children,
}: {
  href: string
  className?: string
  onClick?: React.AnchorHTMLAttributes<HTMLAnchorElement>['onClick']
  children: ReactNode
}) {
  return (
    <NavItem className={className}>
      <a
        className="navbar-link"
        role="menuitem"
        href={href}
        onClick={onClick}
      >
        {children}
      </a>
    </NavItem>
  )
}
