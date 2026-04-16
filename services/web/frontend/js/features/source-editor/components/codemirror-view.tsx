import { memo, useCallback } from 'react'
import { useCodeMirrorViewContext } from './codemirror-context'

function CodeMirrorView() {
  const view = useCodeMirrorViewContext()

  // append the editor view dom to the container node when mounted
  const containerRef = useCallback(
    (node: HTMLDivElement) => {
      if (node) {
        node.appendChild(view.dom)
      }
    },
    [view]
  )

  return <div ref={containerRef} style={{ height: '100%' }} />
}

export default memo(CodeMirrorView)
