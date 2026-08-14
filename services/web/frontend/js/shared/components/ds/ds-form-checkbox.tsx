import { useId, type InputHTMLAttributes, type ReactNode } from 'react'
import { Checkbox } from '@/shared/components/ui/checkbox'
import { Field, FieldLabel } from '@/shared/components/ui/field'

type DSFormCheckboxProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'type'
> & { label?: ReactNode }

function DSFormCheckbox({
  checked,
  className,
  defaultChecked,
  disabled,
  id,
  label,
  onChange,
  ...props
}: DSFormCheckboxProps) {
  const generatedId = useId()
  const controlId = id ?? generatedId

  return (
    <Field className={className} orientation="horizontal">
      <Checkbox
        {...props}
        checked={checked}
        defaultChecked={defaultChecked}
        disabled={disabled}
        id={controlId}
        onCheckedChange={nextChecked => {
          onChange?.({
            currentTarget: { checked: nextChecked === true },
            target: { checked: nextChecked === true },
          } as React.ChangeEvent<HTMLInputElement>)
        }}
      />
      {label ? <FieldLabel htmlFor={controlId}>{label}</FieldLabel> : null}
    </Field>
  )
}

export default DSFormCheckbox
