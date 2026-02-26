import { useState } from 'react'

export function useTestSummary() {
  const [isTest, setIsTest] = useState(true)

  return {
    isTest,
    setIsTest,
  }
}
