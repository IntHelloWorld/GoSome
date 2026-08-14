import { FieldLabel } from '@/shared/components/ui/field'
import { useOLFormGroup } from '@/shared/components/ol/ol-form-group'

function OLFormLabel({
  className,
  ...props
}: React.LabelHTMLAttributes<HTMLLabelElement>) {
  const controlId = useOLFormGroup()
  return (
    <FieldLabel
      className={className}
      htmlFor={props.htmlFor ?? controlId}
      {...props}
    />
  )
}

export default OLFormLabel
