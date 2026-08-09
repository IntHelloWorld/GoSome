import { Label } from '@/shared/components/ui/label'
import { cn } from '@/lib/utils'
import { useFormControlId } from './form-context'

function ShadcnFormLabel({
  className,
  htmlFor,
  ...props
}: React.ComponentProps<typeof Label>) {
  const controlId = useFormControlId()

  return (
    <Label
      htmlFor={htmlFor ?? controlId}
      {...props}
      className={cn('tw-mb-2 tw-block', className)}
    />
  )
}

export default ShadcnFormLabel
