import { forwardRef } from 'react'
import {
  NativeSelect,
  type NativeSelectProps,
} from '@/shared/components/ui/native-select'

type OLFormSelectProps = Omit<NativeSelectProps, 'size' | 'selectClassName'> & {
  isInvalid?: boolean
  isValid?: boolean
  size?: 'sm' | 'lg'
}

const OLFormSelect = forwardRef<HTMLSelectElement, OLFormSelectProps>(
  ({ className, isInvalid, isValid, size, ...props }, ref) => {
    return (
      <NativeSelect
        ref={ref}
        className={className}
        aria-invalid={isInvalid || props['aria-invalid'] || undefined}
        size={size === 'sm' ? 'sm' : 'default'}
        data-valid={isValid || undefined}
        {...props}
      />
    )
  }
)
OLFormSelect.displayName = 'OLFormSelect'

export default OLFormSelect
