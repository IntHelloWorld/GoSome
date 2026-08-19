import { PropsWithChildren } from 'react'
import AppIcon, { type AppIconName } from '@/shared/components/app-icon'

type Props = {
  onClick?: () => void
  icon?: AppIconName
  svgIcon?: React.ReactElement | null
  disabled?: boolean
  disabledAccesibilityText?: string
  type?: 'button' | 'link'
  href?: string
  translate?: React.HTMLAttributes<HTMLElement>['translate']
}

function LeftMenuButtonIcon({
  svgIcon,
  icon,
}: {
  svgIcon?: React.ReactElement | null
  icon?: AppIconName
}) {
  if (svgIcon) {
    return <div className="app-icon">{svgIcon}</div>
  } else if (icon) {
    return <AppIcon name={icon} />
  } else return null
}

export default function LeftMenuButton({
  children,
  svgIcon,
  onClick,
  icon,
  disabled = false,
  disabledAccesibilityText,
  type = 'button',
  href,
  translate,
}: PropsWithChildren<Props>) {
  if (disabled) {
    return (
      <div className="left-menu-button link-disabled">
        <LeftMenuButtonIcon svgIcon={svgIcon} icon={icon} />
        <span translate={translate}>{children}</span>
        {disabledAccesibilityText ? (
          <span className="tw:sr-only">{disabledAccesibilityText}</span>
        ) : null}
      </div>
    )
  }

  if (type === 'button') {
    return (
      <button onClick={onClick} className="left-menu-button">
        <LeftMenuButtonIcon svgIcon={svgIcon} icon={icon} />
        <span translate={translate}>{children}</span>
      </button>
    )
  } else {
    return (
      <a
        href={href}
        target="_blank"
        rel="noreferrer"
        className="left-menu-button"
      >
        <LeftMenuButtonIcon svgIcon={svgIcon} icon={icon} />
        <span translate={translate}>{children}</span>
      </a>
    )
  }
}
