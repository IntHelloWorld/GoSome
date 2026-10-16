import { type RefObject, useCallback, useEffect } from 'react'
import { useCodeMirrorViewContext } from '@/features/source-editor/components/codemirror-context'

export const useReviewPanelScrollSync = (
  scrollContainerRef: RefObject<HTMLDivElement>,
  enabled: boolean
) => {
  const view = useCodeMirrorViewContext()

  const syncLayout = useCallback(() => {
    const reviewScrollDOM = scrollContainerRef.current

    if (!enabled || !reviewScrollDOM) {
      return
    }

    const editorTop = view.scrollDOM.getBoundingClientRect().top
    const reviewTop = reviewScrollDOM.getBoundingClientRect().top

    reviewScrollDOM.style.setProperty(
      '--review-panel-content-offset',
      `${Math.max(0, editorTop - reviewTop)}px`
    )
    reviewScrollDOM.scrollTop = view.scrollDOM.scrollTop
  }, [enabled, scrollContainerRef, view])

  useEffect(() => {
    const reviewScrollDOM = scrollContainerRef.current

    if (!enabled || !reviewScrollDOM) {
      return
    }

    const editorScrollDOM = view.scrollDOM
    const syncFromEditor = () => {
      reviewScrollDOM.scrollTop = editorScrollDOM.scrollTop
    }
    const syncFromReviewPanel = () => {
      editorScrollDOM.scrollTop = reviewScrollDOM.scrollTop
    }

    syncLayout()

    editorScrollDOM.addEventListener('scroll', syncFromEditor, {
      passive: true,
    })
    reviewScrollDOM.addEventListener('scroll', syncFromReviewPanel, {
      passive: true,
    })
    window.addEventListener('editor:geometry-change', syncLayout)

    const resizeObserver = new ResizeObserver(syncLayout)
    resizeObserver.observe(editorScrollDOM)
    resizeObserver.observe(reviewScrollDOM)

    return () => {
      editorScrollDOM.removeEventListener('scroll', syncFromEditor)
      reviewScrollDOM.removeEventListener('scroll', syncFromReviewPanel)
      window.removeEventListener('editor:geometry-change', syncLayout)
      resizeObserver.disconnect()
    }
  }, [enabled, scrollContainerRef, syncLayout, view])
}
