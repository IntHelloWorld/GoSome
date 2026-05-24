import { CSSProperties, useCallback, useEffect, useState } from 'react'
import { useCodeMirrorViewContext } from '@/features/source-editor/components/codemirror-context'
import useEventListener from '@/shared/hooks/use-event-listener'
import { useEditorPropertiesContext } from '@/features/ide-react/context/editor-properties-context'

export function useSchemaPanelStyles(): CSSProperties {
  const view = useCodeMirrorViewContext()
  const { showVisual } = useEditorPropertiesContext()

  const [styles, setStyles] = useState<CSSProperties>({
    '--schema-panel-header-height': '36px',
  } as CSSProperties)

  const updateScrollDomVariables = useCallback((element: HTMLDivElement) => {
    const { top, bottom } = element.getBoundingClientRect()

    setStyles(value => ({
      ...value,
      '--schema-panel-top': `${top}px`,
      '--schema-panel-bottom': `${bottom}px`,
    }))
  }, [])

  const setContentDomHeight = useCallback((height: number) => {
    setStyles(value => ({
      ...value,
      '--schema-panel-height': `${height}px`,
    }))
  }, [])

  const updateContentDomVariables = useCallback((element: HTMLDivElement) => {
    const height = element.scrollHeight

    setContentDomHeight(height)
  }, [setContentDomHeight])

  const getResizeObserverHeight = useCallback((entry: ResizeObserverEntry) => {
    return entry.borderBoxSize?.[0]?.blockSize ?? entry.contentRect.height
  }, [])

  const updateComposerVariables = useCallback(() => {
    const composerElement = document.querySelector(
      '.composer-editor'
    ) as HTMLDivElement | null
    const composerContentElement = document.querySelector(
      '.composer-editor__content'
    ) as HTMLDivElement | null

    if (composerElement) {
      updateScrollDomVariables(composerElement)
    }

    if (composerContentElement) {
      updateContentDomVariables(composerContentElement)
    } else if (composerElement) {
      updateContentDomVariables(composerElement)
    }
  }, [updateContentDomVariables, updateScrollDomVariables])

  const updateAllStyles = useCallback(() => {
    if (showVisual) {
      updateComposerVariables()
      return
    }

    if (view?.scrollDOM) {
      updateScrollDomVariables(view.scrollDOM)
    }
    if (view?.contentDOM) {
      updateContentDomVariables(view.contentDOM)
    }
  }, [
    showVisual,
    view,
    updateComposerVariables,
    updateScrollDomVariables,
    updateContentDomVariables,
  ])

  useEventListener('editor:geometry-change', updateAllStyles)

  useEffect(() => {
    if ('ResizeObserver' in window) {
      if (showVisual) {
        updateComposerVariables()

        const composerElement = document.querySelector(
          '.composer-editor'
        ) as HTMLDivElement | null
        const composerContentElement = document.querySelector(
          '.composer-editor__content'
        ) as HTMLDivElement | null

        const observedElements = [
          composerElement,
          composerContentElement,
        ].filter(Boolean) as HTMLDivElement[]

        if (observedElements.length === 0) {
          return
        }

        const observer = new window.ResizeObserver(entries => {
          const composerEntry = entries.find(
            entry => entry.target === composerElement
          )
          const contentEntry = entries.find(
            entry => entry.target === composerContentElement
          )

          if (composerEntry) {
            updateScrollDomVariables(composerEntry.target as HTMLDivElement)
          }

          if (contentEntry) {
            setContentDomHeight(getResizeObserverHeight(contentEntry))
          } else if (composerEntry && !composerContentElement) {
            setContentDomHeight(getResizeObserverHeight(composerEntry))
          }
        })

        observedElements.forEach(element => observer.observe(element))

        return () => {
          observer.disconnect()
        }
      }

      updateScrollDomVariables(view.scrollDOM)
      updateContentDomVariables(view.contentDOM)

      const scrollDomObserver = new window.ResizeObserver(entries =>
        updateScrollDomVariables(entries[0]?.target as HTMLDivElement)
      )
      scrollDomObserver.observe(view.scrollDOM)

      const contentDomObserver = new window.ResizeObserver(entries => {
        const entry = entries[0]
        if (entry) {
          setContentDomHeight(getResizeObserverHeight(entry))
        }
      })
      contentDomObserver.observe(view.contentDOM)

      return () => {
        scrollDomObserver.disconnect()
        contentDomObserver.disconnect()
      }
    }
  }, [
    showVisual,
    view,
    updateComposerVariables,
    updateScrollDomVariables,
    updateContentDomVariables,
    getResizeObserverHeight,
    setContentDomHeight,
  ])

  return styles
}
