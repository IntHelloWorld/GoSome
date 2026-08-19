import { useTranslation } from 'react-i18next'
import AppIcon from '@/shared/components/app-icon'
import { Button } from '@/shared/components/ui/button'

type CloseProps = {
  onDismiss: React.MouseEventHandler<HTMLButtonElement>
  variant?: 'light' | 'dark'
}

function Close({ onDismiss, variant = 'light' }: CloseProps) {
  const { t } = useTranslation()

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      className={`tw:float-end ${variant === 'dark' ? 'tw:text-white tw:hover:bg-white/10 tw:hover:text-white' : ''}`}
      onClick={onDismiss}
      aria-label={t('close')}
    >
      <AppIcon name="close" />
    </Button>
  )
}

export default Close
