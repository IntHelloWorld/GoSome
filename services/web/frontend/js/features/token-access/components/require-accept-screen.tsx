import { FC } from 'react'
import { useTranslation } from 'react-i18next'
import getMeta from '@/utils/meta'
import OLCard from '@/shared/components/ol/ol-card'
import OLButton from '@/shared/components/ol/ol-button'

export type RequireAcceptData = {
  projectName?: string
}

export const RequireAcceptScreen: FC<{
  requireAcceptData: RequireAcceptData
  sendPostRequest: (confirmedByUser: boolean) => void
}> = ({ requireAcceptData, sendPostRequest }) => {
  const { t } = useTranslation()
  const user = getMeta('ol-user')

  return (
    <div className="tw:mx-auto tw:w-full tw:max-w-(--tw-breakpoint-xl) tw:px-3">
      <OLCard className="tw:mx-auto tw:max-w-2xl">
        <div className="tw:space-y-6 tw:text-center">
          <div className="tw:space-y-2">
            <p className="tw:text-muted-foreground">{t('youre_joining')}</p>
            <h1 className="tw:text-2xl tw:font-semibold tw:tracking-tight">
              {requireAcceptData.projectName || t('this_project')}
            </h1>
            {user && (
              <p className="tw:text-sm tw:text-muted-foreground">
                {t('as_email', { email: user.email })}
              </p>
            )}
          </div>

          <p className="tw:mx-auto tw:max-w-xl tw:text-muted-foreground">
            {t(
              'your_name_and_email_address_will_be_visible_to_the_project_owner_and_other_editors'
            )}
          </p>

          <div className="tw:flex tw:flex-wrap tw:justify-center tw:gap-3">
            <OLButton href="/project" size="lg" variant="secondary">
              {t('back_to_your_projects')}
            </OLButton>
            <OLButton
              size="lg"
              type="submit"
              onClick={() => sendPostRequest(true)}
            >
              {t('ok_join_project')}
            </OLButton>
          </div>
        </div>
      </OLCard>
    </div>
  )
}
