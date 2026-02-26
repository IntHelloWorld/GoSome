import { CSSProperties, useCallback, useEffect, useState } from 'react'
import { useCodeMirrorViewContext } from '@/features/source-editor/components/codemirror-context'
import useEventListener from '@/shared/hooks/use-event-listener'

export const useReviewPanelStyles = () => {
  const view = useCodeMirrorViewContext()

  const [styles, setStyles] = useState<CSSProperties>({
    '--review-panel-header-height': '36px',
  } as CSSProperties)

  const updateScrollDomVariables = useCallback((element: HTMLDivElement) => {
    const { top, bottom } = element.getBoundingClientRect()

    setStyles(value => ({
      ...value,
      '--review-panel-top': `${top}px`,
      '--review-panel-bottom': `${bottom}px`,
    }))
  }, [])

  const updateContentDomVariables = useCallback((element: HTMLDivElement) => {
    const height = element.scrollHeight

    setStyles(value => ({
      ...value,
      '--review-panel-height': `${height}px`,
    }))
  }, [])

  const updateAllStyles = useCallback(() => {
    if (view?.scrollDOM) {
      updateScrollDomVariables(view.scrollDOM)
    }
    if (view?.contentDOM) {
      updateContentDomVariables(view.contentDOM)
    }
  }, [view, updateScrollDomVariables, updateContentDomVariables])

  useEventListener('editor:geometry-change', updateAllStyles)

  useEffect(() => {
    if ('ResizeObserver' in window) {
      updateScrollDomVariables(view.scrollDOM)
      updateContentDomVariables(view.contentDOM)

      const scrollDomObserver = new window.ResizeObserver(entries =>
        updateScrollDomVariables(entries[0]?.target as HTMLDivElement)
      )
      scrollDomObserver.observe(view.scrollDOM)

      const contentDomObserver = new window.ResizeObserver(entries =>
        updateContentDomVariables(entries[0]?.target as HTMLDivElement)
      )
      contentDomObserver.observe(view.contentDOM)

      return () => {
        scrollDomObserver.disconnect()
        contentDomObserver.disconnect()
      }
    }
  }, [view, updateScrollDomVariables, updateContentDomVariables])

  return styles
}
