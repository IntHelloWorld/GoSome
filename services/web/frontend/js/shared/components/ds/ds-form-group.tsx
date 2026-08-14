import {
  createContext,
  forwardRef,
  useContext,
  type HTMLAttributes,
} from 'react'
import { Field } from '@/shared/components/ui/field'

const DSFormGroupContext = createContext<string | undefined>(undefined)

export function useDSFormGroup() {
  return useContext(DSFormGroupContext)
}

export type DSFormGroupProps = HTMLAttributes<HTMLDivElement> & {
  controlId?: string
}

const DSFormGroup = forwardRef<HTMLDivElement, DSFormGroupProps>(
  ({ controlId, ...props }, ref) => (
    <DSFormGroupContext.Provider value={controlId}>
      <Field ref={ref} {...props} />
    </DSFormGroupContext.Provider>
  )
)
DSFormGroup.displayName = 'DSFormGroup'

export default DSFormGroup
