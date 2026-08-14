import { useId, type InputHTMLAttributes, type ReactNode } from 'react'
import { Field, FieldLabel } from '@/shared/components/ui/field'

type DSFormRadioProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & {
  label?: ReactNode
}

function DSFormRadio({ className, id, label, ...props }: DSFormRadioProps) {
  const generatedId = useId()
  const controlId = id ?? generatedId

  return (
    <Field className={className} orientation="horizontal">
      <input {...props} id={controlId} type="radio" />
      {label ? <FieldLabel htmlFor={controlId}>{label}</FieldLabel> : null}
    </Field>
  )
}

export default DSFormRadio
