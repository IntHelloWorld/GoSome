import { useTranslation } from 'react-i18next'
import Button, {
  type ShadcnButtonProps,
} from '@/shared/components/shadcn/button'

const isValidEmail = (email: string) => {
  return Boolean(email)
}

type AddNewEmailColProps = {
  email: string
} & ShadcnButtonProps

function AddNewEmailBtn({
  email,
  disabled,
  isLoading,
  ...props
}: AddNewEmailColProps) {
  const { t } = useTranslation()

  return (
    <Button
      variant="primary"
      disabled={(disabled && !isLoading) || !isValidEmail(email)}
      isLoading={isLoading}
      loadingLabel={t('adding')}
      {...props}
    >
      {t('add_new_email')}
    </Button>
  )
}

export default AddNewEmailBtn
