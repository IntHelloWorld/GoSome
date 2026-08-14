import { forwardRef, type ElementType, type HTMLAttributes } from 'react'
import { badgeVariants } from '@/shared/components/ui/badge'
import { cn } from '@/lib/utils'

type BadgeVariant = 'default' | 'secondary' | 'destructive' | 'outline'

const backgroundVariantMap: Record<string, BadgeVariant> = {
  primary: 'default',
  secondary: 'secondary',
  light: 'secondary',
  info: 'secondary',
  beta: 'secondary',
  success: 'secondary',
  warning: 'outline',
  'warning-light-bg': 'outline',
  danger: 'destructive',
}

const textColorMap: Record<string, string> = {
  primary: 'tw:text-primary',
  secondary: 'tw:text-secondary-foreground',
  success: 'tw:text-success',
  warning: 'tw:text-(--content-warning)',
  danger: 'tw:text-destructive',
}

export type BadgeProps = HTMLAttributes<HTMLElement> & {
  as?: ElementType
  badgeContentRef?: React.RefObject<HTMLElement>
  bg?: string
  pill?: boolean
  prepend?: React.ReactNode
  text?: string
}

const Badge = forwardRef<HTMLElement, BadgeProps>(
  (
    {
      as: Component = 'span',
      badgeContentRef,
      bg = 'primary',
      children,
      className,
      pill,
      prepend,
      text,
      ...props
    },
    ref
  ) => (
    <Component
      ref={ref}
      className={cn(
        badgeVariants({ variant: backgroundVariantMap[bg] ?? 'outline' }),
        'badge',
        pill && 'tw:rounded-full',
        text && textColorMap[text],
        className
      )}
      {...props}
    >
      {prepend ? <span className="badge-prepend">{prepend}</span> : null}
      <span className="badge-content" ref={badgeContentRef}>
        {children}
      </span>
    </Component>
  )
)
Badge.displayName = 'Badge'

export default Badge
