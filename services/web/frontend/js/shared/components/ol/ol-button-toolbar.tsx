import { cn } from '@/lib/utils'

function OLButtonToolbar({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'ol-button-toolbar tw:flex tw:flex-nowrap tw:gap-2',
        className
      )}
      role={props.role ?? 'toolbar'}
      {...props}
    />
  )
}

export default OLButtonToolbar
