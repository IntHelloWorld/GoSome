import {
  createContext,
  forwardRef,
  useContext,
  type HTMLAttributes,
} from 'react'
import { Field } from '@/shared/components/ui/field'

const FormGroupControlIdContext = createContext<string | undefined>(undefined)

export function useFormGroupControlId() {
  return useContext(FormGroupControlIdContext)
}

export type FormGroupProps = HTMLAttributes<HTMLDivElement> & {
  controlId?: string
}

const FormGroup = forwardRef<HTMLDivElement, FormGroupProps>(
  ({ controlId, ...props }, ref) => (
    <FormGroupControlIdContext.Provider value={controlId}>
      <Field {...props} ref={ref} />
    </FormGroupControlIdContext.Provider>
  )
)
FormGroup.displayName = 'FormGroup'

export default FormGroup
