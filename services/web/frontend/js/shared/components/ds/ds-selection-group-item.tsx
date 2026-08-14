import { useId } from 'react'
import { Field, FieldLabel } from '@/shared/components/ui/field'

type DSSelectionGroupItemProps<ValueType> = {
  checked?: boolean
  disabled?: boolean
  onChange?: (value: ValueType) => void
  required?: boolean
  children: React.ReactNode
} & (
  | {
      type: 'radio'
      name: string
      value: ValueType
    }
  | {
      type: 'checkbox'
      name?: string
      value?: ValueType
    }
)

export default function DSSelectionGroupItem(
  props: DSSelectionGroupItemProps<any>
) {
  const id = useId()

  return (
    <Field orientation="horizontal">
      <input
        id={id}
        type={props.type}
        name={props.name}
        value={props.value}
        checked={props.checked}
        disabled={props.disabled}
        required={props.required}
        onChange={() => props.onChange?.(props.value)}
      />
      <FieldLabel htmlFor={id}>{props.children}</FieldLabel>
    </Field>
  )
}
