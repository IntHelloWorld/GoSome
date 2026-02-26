import { useEffect, useState } from 'react'

export function useSchemaPanelResize() {
  const [width, setWidth] = useState(320)

  useEffect(() => {
    const savedWidth = localStorage.getItem('schema-panel-width')
    if (savedWidth) {
      setWidth(parseInt(savedWidth, 10))
    }
  }, [])

  const setPanelWidth = (newWidth: number) => {
    setWidth(newWidth)
    localStorage.setItem('schema-panel-width', newWidth.toString())
  }

  return {
    width,
    setPanelWidth,
  }
}
