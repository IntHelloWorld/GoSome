import { useTranslation, Trans } from 'react-i18next'
import Button from '@/shared/components/shadcn/button'
import {
  ShadcnModal,
  ShadcnModalBody,
  ShadcnModalFooter,
  ShadcnModalHeader,
  ShadcnModalTitle,
} from '@/shared/components/shadcn/modal'
import { type UserEmailData } from '../../../../../../../../types/user-email'

type ConfirmationModalProps = {
  email: string
  isConfirmDisabled: boolean
  onConfirm: () => void
  onHide: () => void
  primary?: UserEmailData
  show?: boolean
}

function ConfirmationModal({
  email,
  isConfirmDisabled,
  show,
  onConfirm,
  onHide,
  primary,
}: ConfirmationModalProps) {
  const { t } = useTranslation()

  return (
    <ShadcnModal show={show} onHide={onHide}>
      <ShadcnModalHeader>
        <ShadcnModalTitle>{t('confirm_primary_email_change')}</ShadcnModalTitle>
      </ShadcnModalHeader>
      <ShadcnModalBody className="tw:pb-0">
        <p>
          <Trans
            i18nKey="do_you_want_to_change_your_primary_email_address_to"
            components={{ b: <b /> }}
            values={{ email }}
            shouldUnescape
            tOptions={{ interpolation: { escapeValue: true } }}
          />
        </p>
        <p>{t('log_in_with_primary_email_address')}</p>
        {primary && !primary.confirmedAt && (
          <p>
            <Trans
              i18nKey="this_will_remove_primary_email"
              components={{ b: <b /> }}
              values={{ email: primary.email }}
              shouldUnescape
              tOptions={{ interpolation: { escapeValue: true } }}
            />
          </p>
        )}
      </ShadcnModalBody>
      <ShadcnModalFooter>
        <Button variant="secondary" onClick={onHide}>
          {t('cancel')}
        </Button>
        <Button
          variant="primary"
          disabled={isConfirmDisabled}
          onClick={onConfirm}
        >
          {t('change_primary_email')}
        </Button>
      </ShadcnModalFooter>
    </ShadcnModal>
  )
}

export default ConfirmationModal
