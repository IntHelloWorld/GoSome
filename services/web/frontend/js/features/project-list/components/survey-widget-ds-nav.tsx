import usePersistedState from '../../../shared/hooks/use-persisted-state'
import getMeta from '../../../utils/meta'
import { useCallback } from 'react'
import Button from '@/shared/components/shadcn/button'
import LinkButton from '@/shared/components/shadcn/link-button'
import { useTranslation } from 'react-i18next'
import { X } from '@phosphor-icons/react'

export function SurveyWidgetDsNav() {
  const { t } = useTranslation()
  const survey = getMeta('ol-survey')
  const [dismissedSurvey, setDismissedSurvey] = usePersistedState(
    `dismissed-${survey?.name}`,
    false
  )

  const dismissSurvey = useCallback(() => {
    setDismissedSurvey(true)
  }, [setDismissedSurvey])

  if (!survey?.name || dismissedSurvey) {
    return null
  }

  return (
    <aside className="user-notifications" aria-label={t('feedback')}>
      <div className="notification-entry">
        <div role="alert" className="survey-notification">
          <div className="notification-body">
            <p className="tw:pr-4 tw:text-base tw:font-bold">{survey.title}</p>
            <p>{survey.text}</p>
            <LinkButton
              variant="secondary"
              size="sm"
              href={survey.url}
              target="_blank"
              rel="noreferrer noopener"
            >
              {survey.cta || t('take_survey')}
            </LinkButton>
          </div>
          <Button
            variant="ghost"
            className="user-notification-close"
            onClick={() => dismissSurvey()}
          >
            <X size={16} onClick={() => dismissSurvey()} />
            <span className="tw:sr-only">{t('close')}</span>
          </Button>
        </div>
      </div>
    </aside>
  )
}
