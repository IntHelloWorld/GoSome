import { forwardRef } from 'react'
import AppIcon from '@/shared/components/app-icon'
import type { IconButtonProps } from '@/shared/components/types/icon-button-props'
import { Button } from '@/shared/components/ui/button'
import { Spinner } from '@/shared/components/ui/spinner'
import { variantMap } from './button'

export type ShadcnIconButtonProps = Omit<
  IconButtonProps,
  'download' | 'href' | 'rel' | 'target'
>

const ShadcnIconButton = forwardRef<HTMLButtonElement, ShadcnIconButtonProps>(
  (
    {
      accessibilityLabel,
      icon,
      isLoading = false,
      loadingLabel,
      size,
      variant = 'ghost',
      ...props
    },
    ref
  ) => (
    <Button
      ref={ref}
      aria-label={
        isLoading ? (loadingLabel ?? accessibilityLabel) : accessibilityLabel
      }
      disabled={isLoading || props.disabled}
      size={size === 'lg' ? 'icon-lg' : 'icon-sm'}
      variant={variantMap[variant]}
      {...props}
    >
      {isLoading ? (
        <Spinner data-testid="ol-spinner" />
      ) : (
        <AppIcon name={icon} />
      )}
    </Button>
  )
)
ShadcnIconButton.displayName = 'ShadcnIconButton'

export default ShadcnIconButton
