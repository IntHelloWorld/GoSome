import type { PropsWithChildren } from 'react'
import ShadcnFormText from '@/shared/components/shadcn/form-text'

export type FormFeedbackProps = PropsWithChildren<{
  className?: string
  type?: 'valid' | 'invalid'
}>

function DSFormFeedback({ type = 'valid', ...props }: FormFeedbackProps) {
  return (
    <ShadcnFormText
      type={type === 'invalid' ? 'error' : 'success'}
      {...props}
    />
  )
}

export default DSFormFeedback
