import { forwardRef } from 'react'
import { ToggleGroupItem } from '@/shared/components/ui/toggle-group'
import { useToggleButtonGroup } from '@/shared/components/ol/ol-toggle-button-group'

type OLToggleButtonProps = Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  'size' | 'type'
> & {
  children?: React.ReactNode
  inputRef?: React.MutableRefObject<HTMLInputElement | null>
  size?: 'sm' | 'lg'
  type?: 'checkbox' | 'radio'
  variant?: 'primary' | 'secondary'
}

const OLToggleButton = forwardRef<HTMLButtonElement, OLToggleButtonProps>(
  (
    {
      checked: _checked,
      children,
      className,
      defaultChecked: _defaultChecked,
      disabled,
      id,
      inputRef,
      name,
      onChange,
      readOnly,
      required,
      size,
      type,
      value = '',
      variant = 'secondary',
      ...props
    },
    ref
  ) => {
    const group = useToggleButtonGroup()
    const selected = group?.isSelected(value) ?? false

    return (
      <>
        <input
          ref={inputRef}
          hidden
          id={id ? `${id}-input` : undefined}
          name={name ?? group?.name}
          type={type ?? group?.type ?? 'radio'}
          value={value}
          checked={selected}
          disabled={disabled}
          onChange={onChange}
          readOnly={readOnly ?? !onChange}
          required={required}
          {...props}
        />
        <ToggleGroupItem
          ref={ref}
          className={className}
          disabled={disabled}
          id={id}
          size={size}
          value={String(value)}
          variant={variant === 'secondary' ? 'outline' : 'default'}
        >
          {children}
        </ToggleGroupItem>
      </>
    )
  }
)
OLToggleButton.displayName = 'OLToggleButton'

export default OLToggleButton
