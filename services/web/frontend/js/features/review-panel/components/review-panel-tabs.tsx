import { FC, memo, useEffect } from 'react'
import classnames from 'classnames'
import AppIcon from '@/shared/components/app-icon'
import { useTranslation } from 'react-i18next'
import {
  useReviewPanelViewActionsContext,
  useReviewPanelViewContext,
} from '../context/review-panel-view-context'
import { useEditorPropertiesContext } from '@/features/ide-react/context/editor-properties-context'
import { Button } from '@/shared/components/ui/button'

const ReviewPanelTabs: FC = () => {
  const subView = useReviewPanelViewContext()
  const { setView: setSubView } = useReviewPanelViewActionsContext()
  const { t } = useTranslation()
  const { showVisual } = useEditorPropertiesContext()

  useEffect(() => {
    if (showVisual && subView === 'cur_file') {
      setSubView('overview')
    }
  }, [setSubView, showVisual, subView])

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        role="tab"
        aria-selected={subView === 'cur_file'}
        aria-controls="review-panel-current-file"
        id="review-panel-tab-button-current-file"
        aria-disabled={showVisual}
        disabled={showVisual}
        className={classnames(
          'review-panel-tab tw:h-full tw:rounded-none tw:text-[11px]',
          {
            'review-panel-tab-active': subView === 'cur_file',
          }
        )}
        onClick={() => setSubView('cur_file')}
      >
        <AppIcon name="description" />
        {t('current_file')}
      </Button>
      <Button
        type="button"
        variant="ghost"
        role="tab"
        aria-selected={subView === 'overview'}
        aria-controls="review-panel-overview"
        id="review-panel-tab-button-overview"
        className={classnames(
          'review-panel-tab tw:h-full tw:rounded-none tw:text-[11px]',
          {
            'review-panel-tab-active': subView === 'overview',
          }
        )}
        onClick={() => setSubView('overview')}
      >
        <AppIcon name="list" />
        {t('overview')}
      </Button>
    </>
  )
}

export default memo(ReviewPanelTabs)
