import Spinner from '@/shared/components/shadcn/spinner'

export type OLSpinnerSize = 'sm' | 'lg'

function OLSpinner({
  size = 'sm',
  className,
}: {
  size?: OLSpinnerSize
  className?: string
}) {
  return <Spinner size={size} className={className} />
}

export default OLSpinner
