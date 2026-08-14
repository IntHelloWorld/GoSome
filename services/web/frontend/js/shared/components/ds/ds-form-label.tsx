import type { LabelHTMLAttributes } from 'react'
import { FieldLabel } from '@/shared/components/ui/field'
import { useDSFormGroup } from '@/shared/components/ds/ds-form-group'

function DSFormLabel({
  htmlFor,
  ...props
}: LabelHTMLAttributes<HTMLLabelElement>) {
  const controlId = useDSFormGroup()
  return <FieldLabel {...props} htmlFor={htmlFor ?? controlId} />
}

export default DSFormLabel
