import React, { ChangeEvent, useCallback, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import useWaitForI18n from '../../../shared/hooks/use-wait-for-i18n'
import getMeta from '../../../utils/meta'
import { useGroupMembersContext } from '../context/group-members-context'
import ErrorAlert from './error-alert'
import MembersList from './members-table/members-list'
import { sendMB } from '../../../infrastructure/event-tracking'
import BackButton from '@/features/group-management/components/back-button'
import OLRow from '@/shared/components/ol/ol-row'
import OLCol from '@/shared/components/ol/ol-col'
import OLCard from '@/shared/components/ol/ol-card'
import OLButton from '@/shared/components/ol/ol-button'
import OLFormControl from '@/shared/components/ol/ol-form-control'
import OLFormText from '@/shared/components/ol/ol-form-text'
import OLNotification from '@/shared/components/ol/ol-notification'
import OLFormLabel from '@/shared/components/ol/ol-form-label'

export default function GroupMembers() {
  const { isReady } = useWaitForI18n()
  const { t } = useTranslation()
  const {
    users,
    selectedUsers,
    addMembers,
    removeMembers,
    removeMemberLoading,
    removeMemberError,
    inviteMemberLoading,
    inviteError,
    memberAdded,
    paths,
  } = useGroupMembersContext()
  const [emailString, setEmailString] = useState<string>('')

  const groupId = getMeta('ol-groupId')
  const groupName = getMeta('ol-groupName')
  const groupSize = getMeta('ol-groupSize')
  const canUseFlexibleLicensing = getMeta('ol-canUseFlexibleLicensing')
  const canUseAddSeatsFeature = getMeta('ol-canUseAddSeatsFeature')
  const hasWriteAccess = getMeta('ol-hasWriteAccess')

  const handleEmailsChange = useCallback(
    (e: ChangeEvent<HTMLInputElement>) => {
      setEmailString(e.target.value)
    },
    [setEmailString]
  )

  if (!isReady) {
    return null
  }

  const onAddMembersSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    addMembers(emailString)
  }

  const groupSizeDetails = () => {
    if (canUseFlexibleLicensing) {
      return (
        <small data-testid="group-size-details">
          <strong>
            {users.length === 1
              ? t('you_have_1_license_and_your_plan_supports_up_to_y', {
                  groupSize,
                })
              : t('you_have_x_licenses_and_your_plan_supports_up_to_y', {
                  addedUsersSize: users.length,
                  groupSize,
                })}
          </strong>
          {canUseAddSeatsFeature && (
            <>
              {' '}
              <a
                href="/user/subscription/group/add-users"
                rel="noreferrer noopener"
                onClick={() => sendMB('flex-add-users')}
              >
                {t('buy_more_licenses')}.
              </a>
            </>
          )}
        </small>
      )
    }

    return (
      <small>
        <Trans
          i18nKey="you_have_added_x_of_group_size_y"
          components={[<strong />, <strong />]} // eslint-disable-line react/jsx-key
          values={{ addedUsersSize: users.length, groupSize }}
          shouldUnescape
          tOptions={{ interpolation: { escapeValue: true } }}
        />
      </small>
    )
  }

  return (
    <div className="tw:mx-auto tw:w-full tw:px-3">
      <OLRow>
        <OLCol lg={{ span: 10, offset: 1 }}>
          <div
            className="tw:mb-6 tw:flex tw:items-center tw:gap-4"
            data-testid="group-heading"
          >
            <BackButton
              href="/user/subscription"
              accessibilityLabel={t('back_to_subscription')}
            />
            <h1 className="tw:m-0 tw:break-all tw:text-2xl tw:font-semibold tw:tracking-tight">
              {groupName || t('group_subscription')}
            </h1>
          </div>
          <OLCard>
            <div
              className="tw:mb-4 tw:flex tw:items-start tw:justify-between tw:gap-4 tw:border-b tw:border-border tw:pb-4"
              data-testid="page-header-members-details"
            >
              <h2 className="tw:m-0 tw:text-lg tw:font-semibold tw:tracking-tight">
                {t('members_management')}
              </h2>
              <div className="tw:shrink-0 tw:text-end">
                {selectedUsers.length === 0 && groupSizeDetails()}
                {removeMemberLoading ? (
                  <OLButton variant="danger" disabled>
                    {t('removing')}&hellip;
                  </OLButton>
                ) : (
                  <>
                    {selectedUsers.length > 0 && (
                      <OLButton variant="danger" onClick={removeMembers}>
                        {t('remove_from_group')}
                      </OLButton>
                    )}
                  </>
                )}
              </div>
            </div>
            <div className="tw:mt-3">
              <ErrorAlert error={removeMemberError} />
              <MembersList groupId={groupId} hasWriteAccess={hasWriteAccess} />
            </div>
            <hr />
            {hasWriteAccess && users.length < groupSize && (
              <div
                className="add-more-members-form"
                data-testid="add-more-members-form"
              >
                {memberAdded && (
                  <OLNotification
                    content={t('members_added')}
                    type="success"
                    className="tw:mb-3 tw:mt-2"
                  />
                )}
                <ErrorAlert error={inviteError} />
                <form onSubmit={onAddMembersSubmit}>
                  <OLRow className="tw:items-center">
                    <OLCol lg={8}>
                      <OLFormLabel htmlFor="add-members-emails">
                        {t('invite_more_members')}
                      </OLFormLabel>
                      <OLFormControl
                        id="add-members-emails"
                        type="input"
                        value={emailString}
                        onChange={handleEmailsChange}
                        aria-describedby="invite-more-members-help-text"
                      />
                      <OLFormText id="invite-more-members-help-text">
                        {t('add_comma_separated_emails_help')}
                      </OLFormText>
                    </OLCol>
                    <OLCol lg={4} className="tw:mt-3 tw:lg:mt-0">
                      <div className="tw:flex! tw:flex-col tw:items-center tw:gap-3 tw:text-center tw:lg:flex-row">
                        <OLButton
                          variant="primary"
                          onClick={onAddMembersSubmit}
                          isLoading={inviteMemberLoading}
                          loadingLabel={t('inviting')}
                        >
                          {t('invite')}
                        </OLButton>
                        <a href={paths.exportMembers}>{t('export_csv')}</a>
                      </div>
                    </OLCol>
                  </OLRow>
                </form>
              </div>
            )}
            {(!hasWriteAccess ||
              (users.length >= groupSize && users.length > 0)) && (
              <>
                <ErrorAlert error={inviteError} />
                <OLRow>
                  <OLCol xs={{ span: 2, offset: 10 }}>
                    <a href={paths.exportMembers}>{t('export_csv')}</a>
                  </OLCol>
                </OLRow>
              </>
            )}
          </OLCard>
        </OLCol>
      </OLRow>
    </div>
  )
}
