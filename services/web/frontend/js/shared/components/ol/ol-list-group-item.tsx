import { Item } from '@/shared/components/ui/item'

type OLListGroupItemProps = React.HTMLAttributes<HTMLElement> & {
  action?: boolean
  active?: boolean
  as?: React.ElementType
  disabled?: boolean
  href?: string
  variant?: string
}

function OLListGroupItem({
  action: _action,
  active,
  as: Component = 'button',
  disabled,
  variant: _variant,
  ...props
}: OLListGroupItemProps) {
  return (
    <Item asChild variant={active ? 'muted' : 'outline'}>
      <Component
        aria-current={active || undefined}
        aria-disabled={disabled || undefined}
        disabled={Component === 'button' ? disabled : undefined}
        type={Component === 'button' ? 'button' : undefined}
        {...props}
      />
    </Item>
  )
}

export default OLListGroupItem
