import { useTranslation } from 'react-i18next'
import Button, {
  type ShadcnButtonProps,
} from '@/shared/components/shadcn/button'

function EmailAffiliatedWithInstitution({
  onClick,
  ...props
}: ShadcnButtonProps) {
  const { t } = useTranslation()

  return (
    <div className="tw:mt-1">
      {t('is_email_affiliated')}
      <Button
        variant="link"
        onClick={onClick}
        className="tw:h-auto tw:px-1 tw:py-0"
        {...props}
      >
        {t('let_us_know')}
      </Button>
    </div>
  )
}

export default EmailAffiliatedWithInstitution
