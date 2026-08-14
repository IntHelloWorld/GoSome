import { useState, useEffect, Dispatch, SetStateAction } from 'react'
import { useTranslation, Trans } from 'react-i18next'
import { postJSON, FetchError } from '../../../../infrastructure/fetch-json'
import getMeta from '../../../../utils/meta'
import LeaveModalFormError from './modal-form-error'
import { useLocation } from '../../../../shared/hooks/use-location'
import FormGroup from '@/shared/components/shadcn/form-group'
import FormLabel from '@/shared/components/shadcn/form-label'
import FormControl from '@/shared/components/shadcn/form-control'
import { Checkbox } from '@/shared/components/ui/checkbox'

export type LeaveModalFormProps = {
  setInFlight: Dispatch<SetStateAction<boolean>>
  isFormValid: boolean
  setIsFormValid: Dispatch<SetStateAction<boolean>>
}

function LeaveModalForm({
  setInFlight,
  isFormValid,
  setIsFormValid,
}: LeaveModalFormProps) {
  const { t } = useTranslation()
  const userDefaultEmail = getMeta('ol-usersEmail')!
  const location = useLocation()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState(false)
  const [error, setError] = useState<FetchError | null>(null)

  const handleEmailChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    setEmail(event.target.value)
  }

  const handlePasswordChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    setPassword(event.target.value)
  }

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!isFormValid) {
      return
    }
    setError(null)
    setInFlight(true)
    postJSON('/user/delete', {
      body: {
        password,
      },
    })
      .then(() => {
        location.assign('/')
      })
      .catch(setError)
      .finally(() => {
        setInFlight(false)
      })
  }

  useEffect(() => {
    setIsFormValid(
      !!email &&
        email.toLowerCase() === userDefaultEmail.toLowerCase() &&
        password.length > 0 &&
        confirmation
    )
  }, [setIsFormValid, userDefaultEmail, email, password, confirmation])

  return (
    <form id="leave-form" onSubmit={handleSubmit}>
      <FormGroup controlId="email-input">
        <FormLabel>{t('email')}</FormLabel>
        <FormControl
          type="text"
          required
          value={email}
          onChange={handleEmailChange}
        />
      </FormGroup>
      <FormGroup controlId="password-input">
        <FormLabel>{t('password')}</FormLabel>
        <FormControl
          type="password"
          required
          value={password}
          onChange={handlePasswordChange}
        />
      </FormGroup>
      <div className="tw:mb-4 tw:flex tw:items-start tw:gap-2">
        <Checkbox
          id="confirm-account-deletion"
          required
          checked={confirmation}
          onCheckedChange={checked => {
            if (typeof checked === 'boolean') {
              setConfirmation(checked)
            }
          }}
        />
        <label
          htmlFor="confirm-account-deletion"
          className="tw:text-sm tw:leading-5"
        >
          <Trans
            i18nKey="delete_account_confirmation_label"
            components={[<i />]} // eslint-disable-line react/jsx-key
            values={{
              userDefaultEmail,
            }}
            shouldUnescape
            tOptions={{ interpolation: { escapeValue: true } }}
          />
        </label>
      </div>
      {error ? <LeaveModalFormError error={error} /> : null}
    </form>
  )
}

export default LeaveModalForm
