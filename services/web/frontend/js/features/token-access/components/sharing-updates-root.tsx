import useWaitForI18n from '@/shared/hooks/use-wait-for-i18n'
import { Trans, useTranslation } from 'react-i18next'
import withErrorBoundary from '@/infrastructure/error-boundary'
import { GenericErrorBoundaryFallback } from '@/shared/components/generic-error-boundary-fallback'
import { useCallback, useState } from 'react'
import getMeta from '@/utils/meta'
import { postJSON } from '@/infrastructure/fetch-json'
import { debugConsole } from '@/utils/debugging'
import useAsync from '@/shared/hooks/use-async'
import Notification from '@/shared/components/notification'
import { sendMB } from '@/infrastructure/event-tracking'

import LeaveProjectModal from './leave-project-modal'
import OLButton from '@/shared/components/ol/ol-button'
import { useLocation } from '@/shared/hooks/use-location'
import OLCard from '@/shared/components/ol/ol-card'

function SharingUpdatesRoot() {
  const [showModal, setShowModal] = useState(false)
  const { isReady } = useWaitForI18n()
  const { t } = useTranslation()
  const { isLoading, isSuccess, isError, runAsync } = useAsync()
  const projectId = getMeta('ol-project_id')

  const location = useLocation()
  const joinProject = useCallback(() => {
    sendMB('notification-click', {
      name: 'link-sharing-collaborator',
      button: 'ok',
    })
    runAsync(postJSON(`/project/${projectId}/sharing-updates/join`))
      .then(() => {
        location.assign(`/project/${projectId}`)
      })
      .catch(debugConsole.error)
  }, [runAsync, projectId, location])

  const viewProject = useCallback(() => {
    sendMB('notification-click', {
      name: 'link-sharing-collaborator',
      button: 'anonymous',
    })
    runAsync(postJSON(`/project/${projectId}/sharing-updates/view`))
      .then(() => {
        location.assign(`/project/${projectId}`)
      })
      .catch(debugConsole.error)
  }, [runAsync, projectId, location])

  const leaveProject = useCallback(() => {
    sendMB('notification-click', {
      name: 'link-sharing-collaborator',
      button: 'leave',
    })
    runAsync(postJSON(`/project/${projectId}/leave`))
      .then(() => {
        location.assign('/project')
      })
      .catch(debugConsole.error)
  }, [runAsync, projectId, location])

  if (!isReady) {
    return null
  }

  return (
    <div className="tw:mx-auto tw:w-full tw:max-w-(--tw-breakpoint-xl) tw:px-3">
      <LeaveProjectModal
        handleLeaveAction={leaveProject}
        showModal={showModal}
        handleCloseModal={() => setShowModal(false)}
      />
      <OLCard className="tw:mx-auto tw:max-w-2xl">
        <div className="tw:space-y-6">
          <div className="tw:space-y-3">
            <h1 className="tw:text-2xl tw:font-semibold tw:tracking-tight">
              {t('updates_to_project_sharing')}
            </h1>
            <p className="tw:text-muted-foreground">
              <Trans
                i18nKey="were_making_some_changes_to_project_sharing_this_means_you_will_be_visible"
                components={[
                  // eslint-disable-next-line jsx-a11y/anchor-has-content, react/jsx-key
                  <a
                    href="/blog/changes-to-project-sharing"
                    rel="noopener noreferrer"
                    target="_blank"
                    onClick={() => {
                      sendMB('notification-click', {
                        name: 'link-sharing-collaborator',
                        button: 'learn',
                      })
                    }}
                  />,
                ]}
              />
            </p>
          </div>

          <OLButton
            variant="primary"
            onClick={joinProject}
            disabled={isLoading}
          >
            {t('ok_continue_to_project')}
          </OLButton>

          {isError && (
            <Notification
              type="error"
              content={t('generic_something_went_wrong')}
            />
          )}

          <p className="tw:text-sm tw:text-muted-foreground">
            <Trans
              i18nKey="you_can_also_choose_to_view_anonymously_or_leave_the_project"
              components={[
                // eslint-disable-next-line react/jsx-key
                <OLButton
                  variant="link"
                  onClick={() => viewProject()}
                  disabled={isLoading || isSuccess}
                />,
                // eslint-disable-next-line react/jsx-key
                <OLButton
                  variant="link"
                  onClick={() => setShowModal(true)}
                  disabled={isLoading || isSuccess}
                />,
              ]}
            />
          </p>
        </div>
      </OLCard>
    </div>
  )
}

export default withErrorBoundary(SharingUpdatesRoot, () => (
  <GenericErrorBoundaryFallback />
))
