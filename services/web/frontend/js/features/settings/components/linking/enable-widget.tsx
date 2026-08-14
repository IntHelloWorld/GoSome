import { useTranslation } from 'react-i18next'
import { sendMB } from '@/infrastructure/event-tracking'
import Button from '@/shared/components/shadcn/button'
import LinkButton from '@/shared/components/shadcn/link-button'

function trackUpgradeClick() {
  sendMB('settings-upgrade-click')
}

type ActionButtonProps = {
  hasFeature?: boolean
  linked?: boolean
  handleUnlinkClick: () => void
  handleLinkClick: () => void
  disabled?: boolean
  linkText?: string
  unlinkText?: string
}

export function ActionButton({
  linked,
  handleUnlinkClick,
  handleLinkClick,
  hasFeature,
  disabled,
  linkText,
  unlinkText,
}: ActionButtonProps) {
  const { t } = useTranslation()
  const linkingText = linkText || t('turn_on')
  const unlinkingText = unlinkText || t('turn_off')
  if (!hasFeature) {
    return (
      <LinkButton
        variant="primary"
        href="/user/subscription/plans"
        onClick={trackUpgradeClick}
      >
        <span>{t('upgrade')}</span>
      </LinkButton>
    )
  } else if (linked) {
    return (
      <Button
        variant="danger-ghost"
        onClick={handleUnlinkClick}
        disabled={disabled}
      >
        {unlinkingText}
      </Button>
    )
  } else {
    return (
      <Button
        variant="secondary"
        disabled={disabled}
        onClick={handleLinkClick}
      >
        {linkingText}
      </Button>
    )
  }
}
