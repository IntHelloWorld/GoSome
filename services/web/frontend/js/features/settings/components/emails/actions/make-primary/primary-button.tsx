import Button, {
  type ShadcnButtonProps,
} from '@/shared/components/shadcn/button'
import { useTranslation } from 'react-i18next'

function PrimaryButton({
  children,
  disabled,
  isLoading,
  onClick,
}: ShadcnButtonProps) {
  const { t } = useTranslation()
  return (
    <Button
      size="sm"
      disabled={disabled && !isLoading}
      isLoading={isLoading}
      loadingLabel={t('processing')}
      onClick={onClick}
      variant="secondary"
    >
      {children}
    </Button>
  )
}

export default PrimaryButton
