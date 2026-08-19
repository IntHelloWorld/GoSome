import { createPortal } from 'react-dom'
import { useCodeMirrorViewContext } from '../../source-editor/components/codemirror-context'
import { memo } from 'react'
import ReviewPanel from './review-panel'
import ReviewModeSwitcher from './review-mode-switcher'
import useReviewPanelLayout from '../hooks/use-review-panel-layout'
import ReviewPanelHeader from './review-panel-header'

function ReviewPanelContainer() {
  const view = useCodeMirrorViewContext()
  const { showPanel, mini } = useReviewPanelLayout()

  const dock = document.getElementById('editor-right-review-panel')

  if (!view || !dock) {
    return null
  }

  return createPortal(
    <>
      {showPanel && !mini && <ReviewPanelHeader />}
      <ReviewModeSwitcher />
      {showPanel && <ReviewPanel mini={mini} />}
    </>,
    dock
  )
}

export default memo(ReviewPanelContainer)
