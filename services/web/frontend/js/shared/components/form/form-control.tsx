import { forwardRef } from 'react'
import { useFormGroupControlId } from '@/shared/components/form/form-group'
import { Input } from '@/shared/components/ui/input'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '@/shared/components/ui/input-group'
import { Textarea } from '@/shared/components/ui/textarea'

export type OLBS5FormControlProps = Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  'size'
> & {
  as?: React.ElementType
  append?: React.ReactNode
  bsPrefix?: string
  htmlSize?: number
  isInvalid?: boolean
  isValid?: boolean
  plaintext?: boolean
  prepend?: React.ReactNode
  rows?: number
  size?: 'sm' | 'lg'
}

const FormControl = forwardRef<HTMLInputElement, OLBS5FormControlProps>(
  (
    {
      append,
      as: Component = 'input',
      bsPrefix: _bsPrefix,
      htmlSize,
      id,
      isInvalid,
      isValid,
      plaintext: _plaintext,
      prepend,
      rows,
      size: _size,
      ...props
    },
    ref
  ) => {
    const controlId = useFormGroupControlId()
    const commonProps = {
      ...props,
      'aria-invalid': isInvalid || props['aria-invalid'] || undefined,
      'data-valid': isValid || undefined,
      id: id ?? controlId,
    }

    if (Component === 'textarea') {
      return <Textarea {...commonProps} ref={ref as never} rows={rows} />
    }

    if (Component !== 'input') {
      return (
        <Component {...commonProps} ref={ref} rows={rows} size={htmlSize} />
      )
    }

    if (!prepend && !append) {
      return <Input {...commonProps} ref={ref} size={htmlSize} />
    }

    return (
      <InputGroup data-disabled={props.disabled || undefined}>
        {prepend ? (
          <InputGroupAddon align="inline-start">{prepend}</InputGroupAddon>
        ) : null}
        <InputGroupInput {...commonProps} ref={ref} size={htmlSize} />
        {append ? (
          <InputGroupAddon align="inline-end">{append}</InputGroupAddon>
        ) : null}
      </InputGroup>
    )
  }
)
FormControl.displayName = 'FormControl'

export default FormControl
