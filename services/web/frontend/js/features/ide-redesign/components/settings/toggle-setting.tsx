import React from 'react'
import Setting from './setting'
import { Switch } from '@/shared/components/ui/switch'

export default function ToggleSetting({
  id,
  label,
  description,
  checked,
  onChange,
  disabled,
}: {
  id: string
  label: React.ReactNode
  description: React.ReactNode
  checked: boolean | undefined
  onChange: (newValue: boolean) => void
  disabled?: boolean
}) {
  return (
    <Setting controlId={id} label={label} description={description}>
      <Switch
        id={id}
        checked={checked}
        aria-label={typeof label === 'string' ? label : undefined}
        onCheckedChange={onChange}
        disabled={disabled}
      />
    </Setting>
  )
}
