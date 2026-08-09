import { createContext, useContext } from 'react'

const FormControlIdContext = createContext<string | undefined>(undefined)

export const FormControlIdProvider = FormControlIdContext.Provider

export function useFormControlId() {
  return useContext(FormControlIdContext)
}
