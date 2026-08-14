import { ItemGroup } from '@/shared/components/ui/item'
import { cn } from '@/lib/utils'

type OLListGroupProps = React.HTMLAttributes<HTMLElement> & {
  as?: React.ElementType
  horizontal?: boolean
}

function OLListGroup({
  as: _as,
  className,
  horizontal = false,
  ...props
}: OLListGroupProps) {
  return (
    <ItemGroup
      className={cn(horizontal && 'tw:flex-row', className)}
      {...props}
    />
  )
}

export default OLListGroup
