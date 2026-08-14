import type { HTMLAttributes } from 'react'
import {
  CircleAlertIcon,
  CircleCheckIcon,
  InfoIcon,
  TriangleAlertIcon,
} from 'lucide-react'
import { FieldDescription, FieldError } from '@/shared/components/ui/field'

type FormTextType = 'default' | 'info' | 'success' | 'warning' | 'error'

export type ShadcnFormTextProps = HTMLAttributes<HTMLDivElement> & {
  type?: FormTextType
}

const typeIcons = {
  info: InfoIcon,
  success: CircleCheckIcon,
  warning: TriangleAlertIcon,
  error: CircleAlertIcon,
} as const

function ShadcnFormText({
  type = 'default',
  children,
  ...props
}: ShadcnFormTextProps) {
  const Icon = type === 'default' ? null : typeIcons[type]
  const Component = type === 'error' ? FieldError : FieldDescription

  return (
    <Component {...props}>
      {Icon ? <Icon aria-hidden="true" /> : null}
      <span>{children}</span>
    </Component>
  )
}

export default ShadcnFormText
