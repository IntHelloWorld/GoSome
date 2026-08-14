import { createContext, useContext } from 'react'
import { ToggleGroup } from '@/shared/components/ui/toggle-group'

type ToggleValue = string | number

type ToggleButtonGroupContextValue = {
  isSelected: (value: ToggleValue) => boolean
  name?: string
  type: 'checkbox' | 'radio'
}

const ToggleButtonGroupContext =
  createContext<ToggleButtonGroupContextValue | null>(null)

export function useToggleButtonGroup() {
  return useContext(ToggleButtonGroupContext)
}

type OLToggleButtonGroupProps = Omit<
  React.HTMLAttributes<HTMLDivElement>,
  'defaultValue' | 'onChange'
> & {
  defaultValue?: ToggleValue | ToggleValue[]
  name?: string
  onChange?: (value: any, event: React.ChangeEvent<HTMLInputElement>) => void
  type?: 'checkbox' | 'radio'
  value?: ToggleValue | ToggleValue[]
  vertical?: boolean
}

function toValues(value: ToggleValue | ToggleValue[] | undefined) {
  if (Array.isArray(value)) return value.map(String)
  return value === undefined ? [] : [String(value)]
}

function OLToggleButtonGroup({
  defaultValue,
  name,
  onChange,
  type = 'radio',
  value,
  vertical = false,
  ...props
}: OLToggleButtonGroupProps) {
  const values = toValues(value ?? defaultValue)
  const sharedProps = {
    ...props,
    orientation: vertical ? ('vertical' as const) : ('horizontal' as const),
    spacing: 0,
    variant: 'outline' as const,
  }
  const context = {
    isSelected: (option: ToggleValue) => values.includes(String(option)),
    name,
    type,
  }

  return (
    <ToggleButtonGroupContext.Provider value={context}>
      {type === 'checkbox' ? (
        <ToggleGroup
          {...sharedProps}
          type="multiple"
          value={value === undefined ? undefined : toValues(value)}
          defaultValue={toValues(defaultValue)}
          onValueChange={nextValue =>
            onChange?.(nextValue, {} as React.ChangeEvent<HTMLInputElement>)
          }
        />
      ) : (
        <ToggleGroup
          {...sharedProps}
          type="single"
          value={value === undefined ? undefined : toValues(value)[0]}
          defaultValue={toValues(defaultValue)[0]}
          onValueChange={nextValue =>
            onChange?.(nextValue, {} as React.ChangeEvent<HTMLInputElement>)
          }
        />
      )}
    </ToggleButtonGroupContext.Provider>
  )
}

export default OLToggleButtonGroup
