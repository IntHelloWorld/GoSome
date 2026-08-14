import { Dispatch, SetStateAction, useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { InviteViewTypes } from './group-invite'
import getMeta from '@/utils/meta'
import { FetchError, putJSON } from '@/infrastructure/fetch-json'
import useAsync from '@/shared/hooks/use-async'
import { debugConsole } from '@/utils/debugging'
import Notification from '@/shared/components/notification'
import OLButton from '@/shared/components/ol/ol-button'

export default function JoinGroup({
  setView,
}: {
  setView: Dispatch<SetStateAction<InviteViewTypes>>
}) {
  const { t } = useTranslation()
  const expired = getMeta('ol-expired')
  const inviteToken = getMeta('ol-inviteToken')
  const {
    runAsync,
    isLoading: isJoining,
    isError,
  } = useAsync<never, FetchError>()

  const joinTeam = useCallback(() => {
    runAsync(putJSON(`/subscription/invites/${inviteToken}`))
      .then(() => {
        setView('invite-accepted')
      })
      .catch(debugConsole.error)
  }, [inviteToken, runAsync, setView])

  if (!inviteToken) {
    return null
  }

  return (
    <>
      {isError && (
        <Notification
          type="error"
          content={t('generic_something_went_wrong')}
          className="tw:my-3"
        />
      )}

      <div className="tw:text-center">
        <p>{t('join_team_explanation')}</p>
        {!expired && (
          <div className="tw:flex tw:flex-wrap tw:justify-center tw:gap-3">
            <OLButton variant="secondary" href="/project">
              {t('not_now')}
            </OLButton>
            <OLButton
              variant="primary"
              onClick={() => joinTeam()}
              disabled={isJoining}
            >
              {t('accept_invitation')}
            </OLButton>
          </div>
        )}
      </div>
    </>
  )
}
