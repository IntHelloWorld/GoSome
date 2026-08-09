import { forwardRef } from 'react'
import { Input, type InputProps } from '@/shared/components/ui/input'
import { useFormControlId } from './form-context'

export type ShadcnFormControlProps = InputProps & {
  'data-ol-dirty'?: boolean
  'main-field'?: unknown
}

const ShadcnFormControl = forwardRef<HTMLInputElement, ShadcnFormControlProps>(
  ({ id, 'data-ol-dirty': isDirty, ...props }, ref) => {
    const controlId = useFormControlId()

    return (
      <Input
        ref={ref}
        id={id ?? controlId}
        aria-invalid={isDirty || undefined}
        data-ol-dirty={isDirty || undefined}
        {...props}
      />
    )
  }
)
ShadcnFormControl.displayName = 'ShadcnFormControl'

export default ShadcnFormControl
