import { useState } from 'react'

export function useMoreEntries(maxEntries: number = 10) {
  const [visibleCount, setVisibleCount] = useState(maxEntries)

  const showMore = () => {
    setVisibleCount(prev => prev + maxEntries)
  }

  const showLess = () => {
    setVisibleCount(maxEntries)
  }

  return {
    visibleCount,
    showMore,
    showLess,
  }
}
