import AppIcon from '@/shared/components/app-icon'
import { useTranslation } from 'react-i18next'
import { Card } from '@/shared/components/ui/card'

function ReviewPanelEmptyState() {
  const { t } = useTranslation()

  return (
    <div className="review-panel-empty-state">
      <Card
        size="sm"
        className="review-panel-empty-state-inner tw:max-w-[280px] tw:rounded-lg tw:bg-transparent tw:py-6 tw:text-center"
      >
        <div className="review-panel-empty-state-comment-icon">
          <AppIcon name="question_answer" size={20} />
        </div>
        <p className="review-panel-empty-state-title">
          <strong>{t('no_comments_or_suggestions')}</strong>
        </p>
        <p className="review-panel-empty-state-description">
          {t('no_one_has_commented_or_left_any_suggestions_yet')}
        </p>
      </Card>
    </div>
  )
}

export default ReviewPanelEmptyState
