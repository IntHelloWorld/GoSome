import { forwardRef } from 'react'
import FormControl, {
  type OLBS5FormControlProps,
} from '@/shared/components/form/form-control'
import OLSpinner from '@/shared/components/ol/ol-spinner'
import { useOLFormGroup } from '@/shared/components/ol/ol-form-group'

type OLFormControlProps = OLBS5FormControlProps & {
  'data-ol-dirty'?: unknown
  'main-field'?: any // For the CM6's benefit in the editor search panel
  loading?: boolean
}

const OLFormControl = forwardRef<HTMLInputElement, OLFormControlProps>(
  (props, ref) => {
    const { append, ...rest } = props
    const controlId = useOLFormGroup()

    return (
      <FormControl
        ref={ref}
        {...rest}
        id={rest.id ?? controlId}
        append={rest.loading ? <OLSpinner size="sm" /> : append}
      />
    )
  }
)
OLFormControl.displayName = 'OLFormControl'

export default OLFormControl
