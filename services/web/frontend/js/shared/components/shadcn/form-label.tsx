import { FieldLabel } from '@/shared/components/ui/field'
import { useFormControlId } from './form-context'

function ShadcnFormLabel({
  className,
  htmlFor,
  ...props
}: React.ComponentProps<typeof FieldLabel>) {
  const controlId = useFormControlId()

  return (
    <FieldLabel
      htmlFor={htmlFor ?? controlId}
      {...props}
      className={className}
    />
  )
}

export default ShadcnFormLabel
