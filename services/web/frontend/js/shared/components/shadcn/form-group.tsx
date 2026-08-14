import type { HTMLAttributes } from 'react'
import { FormControlIdProvider } from './form-context'
import { Field } from '@/shared/components/ui/field'

export type ShadcnFormGroupProps = HTMLAttributes<HTMLDivElement> & {
  controlId?: string
}

function ShadcnFormGroup({ controlId, ...props }: ShadcnFormGroupProps) {
  return (
    <FormControlIdProvider value={controlId}>
      <Field {...props} />
    </FormControlIdProvider>
  )
}

export default ShadcnFormGroup
