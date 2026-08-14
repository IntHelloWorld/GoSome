import { FC } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from '@/shared/components/ui/alert'
import OLButton from '@/shared/components/ol/ol-button'

export const AccessAttemptScreen: FC<{
  loadingScreenBrandHeight: string
  inflight: boolean
  accessError: string | boolean
}> = ({ loadingScreenBrandHeight, inflight, accessError }) => {
  const { t } = useTranslation()

  return (
    <div className="loading-screen tw:px-4">
      <div className="loading-screen-brand-container">
        <div
          className="loading-screen-brand"
          style={{ height: loadingScreenBrandHeight }}
        />
      </div>

      <h1 className="loading-screen-label tw:text-center tw:text-2xl tw:font-semibold tw:tracking-tight">
        {t('join_project')}
        {inflight && <LoadingScreenEllipses />}
      </h1>

      {accessError && (
        <div className="tw:mx-auto tw:mt-6 tw:w-full tw:max-w-lg">
          <Alert aria-live="assertive" variant="destructive">
            <AlertTitle>
              {accessError === 'not_found'
                ? t('project_not_found')
                : t('token_access_failure')}
            </AlertTitle>
            <AlertDescription className="tw:mt-2">
              <OLButton href="/" variant="link">
                {t('back_to_home')}
              </OLButton>
            </AlertDescription>
          </Alert>
        </div>
      )}
    </div>
  )
}
const LoadingScreenEllipses = () => (
  <span aria-hidden>
    <span className="loading-screen-ellip">.</span>
    <span className="loading-screen-ellip">.</span>
    <span className="loading-screen-ellip">.</span>
  </span>
)
