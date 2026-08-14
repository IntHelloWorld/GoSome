import type { ElementType, HTMLAttributes } from 'react'
import ShadcnFormText from '@/shared/components/shadcn/form-text'

type TextType = 'default' | 'info' | 'success' | 'warning' | 'error'

export type FormTextProps = HTMLAttributes<HTMLElement> & {
  as?: ElementType
  marginless?: boolean
  muted?: boolean
  type?: TextType
}

export const getFormTextClass = (_type?: TextType) => undefined

function FormText({
  as: _as,
  marginless: _marginless,
  muted: _muted,
  ...props
}: FormTextProps) {
  return <ShadcnFormText {...props} />
}

export default FormText
