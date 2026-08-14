import { Spinner as UiSpinner } from '@/shared/components/ui/spinner'
import { cn } from '@/lib/utils'

type SpinnerProps = React.ComponentProps<typeof UiSpinner> & {
  size?: 'sm' | 'lg'
}

export default function Spinner({
  className,
  size = 'sm',
  ...props
}: SpinnerProps) {
  return (
    <UiSpinner
      className={cn(size === 'lg' && 'tw:size-6', className)}
      data-testid="ol-spinner"
      {...props}
    />
  )
}
