import { useId, useRef, useState } from 'react'
import { Switch } from '@/shared/components/ui/switch'
import { Field, FieldLabel } from '@/shared/components/ui/field'

type OLFormSwitchProps = Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  'size' | 'type'
> & {
  inputRef?: React.MutableRefObject<HTMLInputElement | null>
  label?: React.ReactNode
}

function OLFormSwitch({
  checked,
  className,
  defaultChecked,
  disabled,
  id,
  inputRef,
  label,
  name,
  onChange,
  value,
  ...props
}: OLFormSwitchProps) {
  const generatedId = useId()
  const controlId = id ?? generatedId
  const hiddenInputRef = useRef<HTMLInputElement | null>(null)
  const [internalChecked, setInternalChecked] = useState(
    defaultChecked ?? false
  )
  const isChecked = checked ?? internalChecked

  const setInputRef = (node: HTMLInputElement | null) => {
    hiddenInputRef.current = node
    if (inputRef) inputRef.current = node
  }

  const handleCheckedChange = (nextChecked: boolean) => {
    if (checked === undefined) setInternalChecked(nextChecked)
    if (hiddenInputRef.current) {
      hiddenInputRef.current.checked = nextChecked
      onChange?.({
        currentTarget: hiddenInputRef.current,
        target: hiddenInputRef.current,
      } as React.ChangeEvent<HTMLInputElement>)
    }
  }

  return (
    <Field className={className} orientation="horizontal">
      <input
        ref={setInputRef}
        hidden
        id={controlId}
        type="checkbox"
        checked={isChecked}
        disabled={disabled}
        name={name}
        readOnly
        value={value}
        {...props}
      />
      <Switch
        aria-labelledby={label ? `${controlId}-label` : undefined}
        checked={isChecked}
        disabled={disabled}
        onCheckedChange={handleCheckedChange}
      />
      {label ? (
        <FieldLabel id={`${controlId}-label`} htmlFor={controlId}>
          {label}
        </FieldLabel>
      ) : null}
    </Field>
  )
}

export default OLFormSwitch
