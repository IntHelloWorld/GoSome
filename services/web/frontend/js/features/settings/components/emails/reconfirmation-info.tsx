import { useState } from 'react'
import { UserEmailData } from '../../../../../../types/user-email'
import getMeta from '../../../../utils/meta'
import ReconfirmationInfoSuccess from './reconfirmation-info/reconfirmation-info-success'
import ReconfirmationInfoPromptText from './reconfirmation-info/reconfirmation-info-prompt-text'
import Notification from '@/shared/components/shadcn/notification'
import { useUserEmailsContext } from '@/features/settings/context/user-email-context'
import { ssoAvailableForInstitution } from '@/features/settings/utils/sso'
import { useTranslation } from 'react-i18next'
import { useLocation } from '@/shared/hooks/use-location'
import Button from '@/shared/components/shadcn/button'
import ResendConfirmationCodeModal from '@/features/settings/components/emails/resend-confirmation-code-modal'

type ReconfirmationInfoProps = {
  userEmailData: UserEmailData
}

function ReconfirmationInfo({ userEmailData }: ReconfirmationInfoProps) {
  const reconfirmedViaSAML = getMeta('ol-reconfirmedViaSAML')
  const affiliation = userEmailData.affiliation
  const { t } = useTranslation()
  const { samlInitPath } = getMeta('ol-ExposedSettings')
  const {
    state,
    setLoading: setUserEmailsContextLoading,
    getEmails,
  } = useUserEmailsContext()
  const [isPending, setIsPending] = useState(false)
  const location = useLocation()
  const ssoAvailable = Boolean(
    ssoAvailableForInstitution(affiliation?.institution ?? null)
  )

  if (!affiliation) {
    return null
  }

  if (
    userEmailData.samlProviderId &&
    userEmailData.samlProviderId === reconfirmedViaSAML
  ) {
    return (
      <div className="tw:grid tw:grid-cols-1 tw:lg:grid-cols-12">
        <div className="tw:lg:col-span-12">
          <Notification
            type="info"
            content={
              <ReconfirmationInfoSuccess
                institution={affiliation.institution}
              />
            }
          />
        </div>
      </div>
    )
  }

  if (!affiliation.inReconfirmNotificationPeriod) {
    return null
  }

  return (
    <Notification
      type="info"
      content={
        <ReconfirmationInfoPromptText
          institutionName={affiliation.institution.name}
          primary={userEmailData.default}
        />
      }
      action={
        affiliation?.institution && ssoAvailable ? (
          <Button
            variant="secondary"
            disabled={isPending}
            onClick={() => {
              setIsPending(true)
              location.assign(
                `${samlInitPath}?university_id=${affiliation.institution.id}&reconfirm=/user/settings`
              )
            }}
          >
            {t('confirm_affiliation')}
          </Button>
        ) : (
          <ResendConfirmationCodeModal
            email={userEmailData.email}
            setGroupLoading={setUserEmailsContextLoading}
            groupLoading={state.isLoading}
            onSuccess={getEmails}
            triggerVariant="secondary"
          />
        )
      }
    />
  )
}

export default ReconfirmationInfo
