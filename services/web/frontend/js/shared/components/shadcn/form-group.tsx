import type { HTMLAttributes } from 'react'
import { cn } from '@/lib/utils'
import { FormControlIdProvider } from './form-context'

export type ShadcnFormGroupProps = HTMLAttributes<HTMLDivElement> & {
  controlId?: string
}

function ShadcnFormGroup({
  controlId,
  className,
  ...props
}: ShadcnFormGroupProps) {
  return (
    <FormControlIdProvider value={controlId}>
      <div className={cn('tw-mb-4', className)} {...props} />
    </FormControlIdProvider>
  )
}

export default ShadcnFormGroup
