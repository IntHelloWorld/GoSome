import { cn } from '@/lib/utils'

type OLRowProps = React.HTMLAttributes<HTMLElement> & {
  as?: React.ElementType
}

function OLRow({ as: Component = 'div', className, ...props }: OLRowProps) {
  return (
    <Component
      className={cn('ol-row tw:flex! tw:flex-wrap! tw:-mx-3', className)}
      {...props}
    />
  )
}

export default OLRow
