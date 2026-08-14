import { useTranslation } from 'react-i18next'
import Button, {
  type ShadcnButtonProps,
} from '@/shared/components/shadcn/button'

function AddAnotherEmailBtn({ onClick, ...props }: ShadcnButtonProps) {
  const { t } = useTranslation()

  return (
    <Button
      variant="link"
      onClick={onClick}
      className="tw:h-auto tw:p-0"
      {...props}
    >
      {t('add_another_email')}
    </Button>
  )
}

export default AddAnotherEmailBtn
