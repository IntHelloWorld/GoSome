import { forwardRef } from 'react'
import classNames from 'classnames'
import AppIcon from '@/shared/components/app-icon'
import Button from './button'
import type { IconButtonProps } from '@/shared/components/types/icon-button-props'

const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(
  (
    { accessibilityLabel, icon, isLoading = false, size, className, ...props },
    ref
  ) => {
    const iconButtonClassName = classNames(className, {
      'icon-button': !size,
      'icon-button-small': size === 'sm',
      'icon-button-large': size === 'lg',
    })
    const iconSizeClassName = size === 'lg' ? 'icon-large' : 'icon-small'
    const appIconClassName = classNames(iconSizeClassName, {
      'button-content-hidden': isLoading,
    })

    return (
      <Button
        className={iconButtonClassName}
        isLoading={isLoading}
        aria-label={accessibilityLabel}
        {...props}
        ref={ref}
      >
        <AppIcon className={appIconClassName} name={icon} />
      </Button>
    )
  }
)
IconButton.displayName = 'IconButton'

export default IconButton
