import { forwardRef } from 'react'
import { useTranslation } from 'react-i18next'
import { XIcon } from 'lucide-react'
import { Button } from '@/shared/components/ui/button'

const OLCloseButton = forwardRef<
  HTMLButtonElement,
  React.ButtonHTMLAttributes<HTMLButtonElement>
>((props, ref) => {
  const { t } = useTranslation()

  return (
    <Button
      ref={ref}
      aria-label={t('close')}
      size="icon-sm"
      type="button"
      variant="ghost"
      {...props}
    >
      <XIcon />
    </Button>
  )
})

OLCloseButton.displayName = 'OLCloseButton'

export default OLCloseButton
