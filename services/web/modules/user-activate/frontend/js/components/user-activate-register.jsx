import { useState } from 'react'
import PropTypes from 'prop-types'
import RegisterForm from './register-form'
import OLCard from '@/shared/components/ol/ol-card'
import { useTranslation } from 'react-i18next'
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from '@/shared/components/ui/alert'

function UserActivateRegister() {
  const { t } = useTranslation()
  const [emails, setEmails] = useState([])
  const [failedEmails, setFailedEmails] = useState([])
  const [registerError, setRegisterError] = useState(false)
  const [registrationSuccess, setRegistrationSuccess] = useState(false)

  return (
    <div className="tw:mx-auto tw:w-full tw:max-w-3xl tw:px-4">
      <OLCard>
        <div className="tw:space-y-6">
          <h1 className="tw:text-2xl tw:font-semibold tw:tracking-tight">
            {t('register_new_users')}
          </h1>
          <RegisterForm
            setRegistrationSuccess={setRegistrationSuccess}
            setEmails={setEmails}
            setRegisterError={setRegisterError}
            setFailedEmails={setFailedEmails}
          />
          {registerError ? (
            <UserActivateError failedEmails={failedEmails} />
          ) : null}
          {registrationSuccess ? (
            <>
              <SuccessfulRegistrationMessage />
              <DisplayEmailsList emails={emails} />
            </>
          ) : null}
        </div>
      </OLCard>
    </div>
  )
}

function UserActivateError({ failedEmails }) {
  const { t } = useTranslation()

  return (
    <Alert variant="destructive">
      <AlertTitle>{t('failed_to_register_emails')}</AlertTitle>
      <AlertDescription>
        <ul className="tw:list-disc tw:space-y-1 tw:pl-5">
          {failedEmails.map(email => (
            <li key={email}>{email}</li>
          ))}
        </ul>
      </AlertDescription>
    </Alert>
  )
}

function SuccessfulRegistrationMessage() {
  const { t } = useTranslation()

  return (
    <Alert>
      <AlertTitle>{t('registration_welcome_emails_sent')}</AlertTitle>
      <AlertDescription>
        <p>{t('registration_password_links_help')}</p>
        <p>{t('registration_tokens_expire')}</p>
      </AlertDescription>
    </Alert>
  )
}

function DisplayEmailsList({ emails }) {
  const { t } = useTranslation()

  return (
    <div className="tw:overflow-x-auto tw:rounded-lg tw:border">
      <table className="shadcn-table tw:min-w-xl">
        <thead>
          <tr>
            <th>{t('email')}</th>
            <th>{t('set_password_url')}</th>
          </tr>
        </thead>
        <tbody>
          {emails.map(user => (
            <tr key={user.email}>
              <td>{user.email}</td>
              <td className="tw:break-all">{user.setNewPasswordUrl}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

DisplayEmailsList.propTypes = {
  emails: PropTypes.array,
}
UserActivateError.propTypes = {
  failedEmails: PropTypes.array,
}

export default UserActivateRegister
