import type { AnchorHTMLAttributes } from 'react'
import { Button } from '@/shared/components/ui/button'
import type { ButtonProps } from '@/shared/components/types/button-props'
import { variantMap } from './button'

export type ShadcnLinkButtonProps = AnchorHTMLAttributes<HTMLAnchorElement> & {
  href: string
  size?: ButtonProps['size']
  variant?: ButtonProps['variant']
}

export default function ShadcnLinkButton({
  children,
  className,
  size,
  variant = 'primary',
  ...props
}: ShadcnLinkButtonProps) {
  return (
    <Button
      asChild
      className={className}
      size={size}
      variant={variantMap[variant]}
    >
      <a {...props}>{children}</a>
    </Button>
  )
}
