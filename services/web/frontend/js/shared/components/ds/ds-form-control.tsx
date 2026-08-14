import { forwardRef } from 'react'
import { useDSFormGroup } from '@/shared/components/ds/ds-form-group'
import { Input } from '@/shared/components/ui/input'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '@/shared/components/ui/input-group'

export interface DSFormControlProps extends Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  'size'
> {
  append?: React.ReactNode
  htmlSize?: number
  isInvalid?: boolean
  isValid?: boolean
  prepend?: React.ReactNode
  size?: 'sm' | 'lg'
}

const DSFormControl = forwardRef<HTMLInputElement, DSFormControlProps>(
  (
    {
      append,
      htmlSize,
      id,
      isInvalid,
      isValid,
      prepend,
      size: _size,
      ...props
    },
    ref
  ) => {
    const controlId = useDSFormGroup()
    const inputProps = {
      ...props,
      'aria-invalid': isInvalid || props['aria-invalid'] || undefined,
      'data-valid': isValid || undefined,
      id: id ?? controlId,
      ref,
      size: htmlSize,
    }

    if (!prepend && !append) {
      return <Input {...inputProps} />
    }

    return (
      <InputGroup data-disabled={props.disabled || undefined}>
        {prepend ? (
          <InputGroupAddon align="inline-start">{prepend}</InputGroupAddon>
        ) : null}
        <InputGroupInput {...inputProps} />
        {append ? (
          <InputGroupAddon align="inline-end">{append}</InputGroupAddon>
        ) : null}
      </InputGroup>
    )
  }
)
DSFormControl.displayName = 'DSFormControl'

export default DSFormControl
