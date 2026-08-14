import { useId } from 'react'
import { Checkbox } from '@/shared/components/ui/checkbox'
import {
  Field,
  FieldDescription,
  FieldLabel,
} from '@/shared/components/ui/field'

type OLFormCheckboxProps = Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  'type'
> & {
  description?: string
  inputRef?: React.MutableRefObject<HTMLInputElement | null>
  label?: React.ReactNode
  type?: 'checkbox' | 'radio'
}

function OLFormCheckbox({
  checked,
  className,
  defaultChecked,
  description,
  disabled,
  id,
  inputRef,
  label,
  onChange,
  type = 'checkbox',
  ...props
}: OLFormCheckboxProps) {
  const generatedId = useId()
  const controlId = id ?? generatedId
  const descriptionId = description ? `${controlId}-description` : undefined

  if (type === 'radio') {
    return (
      <Field className={className} orientation="horizontal">
        <input
          ref={inputRef}
          id={controlId}
          type="radio"
          aria-describedby={descriptionId}
          checked={checked}
          defaultChecked={defaultChecked}
          disabled={disabled}
          onChange={onChange}
          {...props}
        />
        {label ? (
          <FieldLabel htmlFor={controlId}>
            {label}
            {description ? (
              <FieldDescription id={descriptionId}>
                {description}
              </FieldDescription>
            ) : null}
          </FieldLabel>
        ) : null}
      </Field>
    )
  }

  return (
    <Field className={className} orientation="horizontal">
      <Checkbox
        id={controlId}
        aria-describedby={descriptionId}
        checked={checked}
        defaultChecked={defaultChecked}
        disabled={disabled}
        onCheckedChange={nextChecked => {
          onChange?.({
            currentTarget: { checked: nextChecked === true },
            target: { checked: nextChecked === true },
          } as React.ChangeEvent<HTMLInputElement>)
        }}
        {...props}
      />
      {label ? (
        <FieldLabel htmlFor={controlId}>
          {label}
          {description ? (
            <FieldDescription id={descriptionId}>
              {description}
            </FieldDescription>
          ) : null}
        </FieldLabel>
      ) : null}
    </Field>
  )
}

export default OLFormCheckbox
