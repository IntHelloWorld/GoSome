import { useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { UserEmailData } from '../../../../../../types/user-email'
import Email from './email'
import InstitutionAndRole from './institution-and-role'
import EmailCell from './cell'
import Actions from './actions'
import { institutionAlreadyLinked } from '../../utils/selectors'
import { useUserEmailsContext } from '../../context/user-email-context'
import getMeta from '../../../../utils/meta'
import { ssoAvailableForInstitution } from '../../utils/sso'
import ReconfirmationInfo from './reconfirmation-info'
import { useLocation } from '../../../../shared/hooks/use-location'
import Button from '@/shared/components/shadcn/button'

type EmailsRowProps = {
  userEmailData: UserEmailData
  primary?: UserEmailData
}

function EmailsRow({ userEmailData, primary }: EmailsRowProps) {
  const hasSSOAffiliation = Boolean(
    userEmailData.affiliation &&
    ssoAvailableForInstitution(userEmailData.affiliation.institution)
  )

  return (
    <>
      <div
        className="tw:grid tw:grid-cols-1 tw:lg:grid-cols-12"
        data-testid="email-row"
      >
        <div className="tw:lg:col-span-4">
          <EmailCell>
            <Email userEmailData={userEmailData} />
          </EmailCell>
        </div>
        <div className="tw:lg:col-span-5">
          {userEmailData.affiliation?.institution && (
            <EmailCell>
              <InstitutionAndRole userEmailData={userEmailData} />
            </EmailCell>
          )}
        </div>
        <div className="tw:lg:col-span-3">
          <EmailCell className="text-lg-end">
            <Actions userEmailData={userEmailData} primary={primary} />
          </EmailCell>
        </div>
      </div>

      {hasSSOAffiliation && (
        <SSOAffiliationInfo userEmailData={userEmailData} />
      )}
      <ReconfirmationInfo userEmailData={userEmailData} />
    </>
  )
}

type SSOAffiliationInfoProps = {
  userEmailData: UserEmailData
}

function SSOAffiliationInfo({ userEmailData }: SSOAffiliationInfoProps) {
  const { samlInitPath } = getMeta('ol-ExposedSettings')
  const { t } = useTranslation()
  const { state } = useUserEmailsContext()
  const location = useLocation()

  const [linkAccountsButtonDisabled, setLinkAccountsButtonDisabled] =
    useState(false)

  function handleLinkAccountsButtonClick() {
    setLinkAccountsButtonDisabled(true)
    location.assign(
      `${samlInitPath}?university_id=${userEmailData.affiliation?.institution?.id}&auto=/user/settings&email=${userEmailData.email}`
    )
  }

  if (
    !userEmailData.samlProviderId &&
    institutionAlreadyLinked(state, userEmailData)
  ) {
    // if the email is not linked to the institution, but there's another email already linked to that institution
    // no SSO affiliation is displayed, since cannot have multiple emails linked to the same institution
    return null
  }

  if (userEmailData.samlProviderId) {
    return (
      <div className="tw:grid tw:grid-cols-1 tw:lg:grid-cols-12">
        <div className="tw:lg:col-span-8 tw:lg:col-start-5">
          <EmailCell>
            <p>
              <Trans
                i18nKey="acct_linked_to_institution_acct_2"
                components={
                  /* eslint-disable-next-line jsx-a11y/anchor-has-content, react/jsx-key */
                  [<strong />]
                }
                values={{
                  institutionName: userEmailData.affiliation?.institution.name,
                }}
                shouldUnescape
                tOptions={{ interpolation: { escapeValue: true } }}
              />
            </p>
          </EmailCell>
        </div>
      </div>
    )
  }

  const domainAlsoForGroupWithDomainCapture =
    userEmailData?.affiliation?.group?.domainCaptureEnabled

  if (domainAlsoForGroupWithDomainCapture) {
    // user is not linked via Commons and should link via groups
    // do not show UI to link to Commons
    return null
  }

  return (
    <div className="tw:grid tw:grid-cols-1 tw:lg:grid-cols-12">
      <div className="tw:lg:col-span-8 tw:lg:col-start-5">
        <div className="horizontal-divider" />
        <div className="tw:grid tw:grid-cols-1 tw:lg:grid-cols-12">
          <div className="tw:lg:col-span-9">
            <EmailCell>
              <p className="tw:text-sm">
                <Trans
                  i18nKey="can_link_your_institution_acct_2"
                  values={{
                    institutionName:
                      userEmailData.affiliation?.institution.name,
                  }}
                  shouldUnescape
                  tOptions={{ interpolation: { escapeValue: true } }}
                  components={
                    /* eslint-disable-next-line jsx-a11y/anchor-has-content, react/jsx-key */
                    [<strong />]
                  }
                />
              </p>
              <p className="tw:text-sm">
                <Trans
                  i18nKey="doing_this_allow_log_in_through_institution_2"
                  components={
                    /* eslint-disable-next-line jsx-a11y/anchor-has-content, react/jsx-key */
                    [<strong />]
                  }
                />{' '}
                <a href="/learn/how-to/Institutional_Login" target="_blank">
                  {t('find_out_more_about_institution_login')}
                </a>
              </p>
            </EmailCell>
          </div>
          <div className="tw:lg:col-span-3 tw:lg:text-right">
            <EmailCell>
              <Button
                variant="primary"
                className="btn-link-accounts"
                disabled={linkAccountsButtonDisabled}
                onClick={handleLinkAccountsButtonClick}
                size="sm"
              >
                {t('link_accounts')}
              </Button>
            </EmailCell>
          </div>
        </div>
      </div>
    </div>
  )
}

export default EmailsRow
