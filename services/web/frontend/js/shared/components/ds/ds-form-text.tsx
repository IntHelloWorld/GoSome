import type { ElementType, HTMLAttributes } from 'react'
import ShadcnFormText from '@/shared/components/shadcn/form-text'

type TextType = 'success' | 'error'

export type FormTextProps = HTMLAttributes<HTMLElement> & {
  as?: ElementType
  marginless?: boolean
  muted?: boolean
  type?: TextType
}

export const getFormTextClass = (_type?: TextType) => undefined

function DSFormText({
  as: _as,
  marginless: _marginless,
  muted: _muted,
  type,
  ...props
}: FormTextProps) {
  return <ShadcnFormText type={type} {...props} />
}

export default DSFormText
