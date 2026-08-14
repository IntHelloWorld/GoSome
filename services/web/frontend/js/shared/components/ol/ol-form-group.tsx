import { createContext, useContext } from 'react'
import { Field, FieldSet } from '@/shared/components/ui/field'

const OLFormGroupContext = createContext<string | undefined>(undefined)

export function useOLFormGroup() {
  return useContext(OLFormGroupContext)
}

type OLFormGroupProps = React.HTMLAttributes<HTMLElement> & {
  as?: React.ElementType
  controlId?: string
}

function OLFormGroup({
  as: Component = 'div',
  controlId,
  ...props
}: OLFormGroupProps) {
  return (
    <OLFormGroupContext.Provider value={controlId}>
      {Component === 'fieldset' ? (
        <FieldSet {...props} />
      ) : (
        <Field {...props} />
      )}
    </OLFormGroupContext.Provider>
  )
}

export default OLFormGroup
