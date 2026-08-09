import type { HTMLAttributes } from 'react'
import MaterialIcon from '@/shared/components/material-icon'
import { cn } from '@/lib/utils'

type FormTextType = 'default' | 'info' | 'success' | 'warning' | 'error'

export type ShadcnFormTextProps = HTMLAttributes<HTMLDivElement> & {
  type?: FormTextType
}

const typeStyles: Record<FormTextType, string> = {
  default: 'tw-text-muted-foreground',
  info: 'tw-text-[var(--content-info)]',
  success: 'tw-text-success',
  warning: 'tw-text-[var(--content-warning)]',
  error: 'tw-text-destructive',
}

const typeIcons: Partial<Record<FormTextType, string>> = {
  info: 'info',
  success: 'check_circle',
  warning: 'warning',
  error: 'error',
}

function ShadcnFormText({
  type = 'default',
  className,
  children,
  ...props
}: ShadcnFormTextProps) {
  const icon = typeIcons[type]

  return (
    <div
      className={cn(
        'tw-mt-2 tw-flex tw-items-start tw-gap-2 tw-text-sm',
        typeStyles[type],
        className
      )}
      {...props}
    >
      {icon ? <MaterialIcon type={icon} /> : null}
      <span>{children}</span>
    </div>
  )
}

export default ShadcnFormText
