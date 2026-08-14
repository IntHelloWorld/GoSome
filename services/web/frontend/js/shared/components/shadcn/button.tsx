import { forwardRef } from 'react'
import { useTranslation } from 'react-i18next'
import MaterialIcon from '@/shared/components/material-icon'
import type { ButtonProps as LegacyButtonProps } from '@/shared/components/types/button-props'
import {
  Button,
  type ButtonProps as UiButtonProps,
} from '@/shared/components/ui/button'
import { Spinner } from '@/shared/components/ui/spinner'

export const variantMap: Record<
  NonNullable<LegacyButtonProps['variant']>,
  NonNullable<UiButtonProps['variant']>
> = {
  primary: 'default',
  secondary: 'outline',
  ghost: 'ghost',
  danger: 'destructive',
  'danger-ghost': 'destructive',
  premium: 'default',
  'premium-secondary': 'outline',
  link: 'link',
}

export const sizeMap: Record<
  NonNullable<LegacyButtonProps['size']>,
  NonNullable<UiButtonProps['size']>
> = {
  sm: 'sm',
  lg: 'lg',
}

export type ShadcnButtonProps = Omit<
  LegacyButtonProps,
  'download' | 'href' | 'rel' | 'target'
>

const ShadcnButton = forwardRef<HTMLButtonElement, ShadcnButtonProps>(
  (
    {
      children,
      className,
      leadingIcon,
      isLoading = false,
      loadingLabel,
      size,
      style,
      trailingIcon,
      variant = 'primary',
      active,
      ...props
    },
    ref
  ) => {
    const { t } = useTranslation()
    const buttonProps = {
      ...props,
      'aria-pressed': props['aria-pressed'] ?? active ?? undefined,
      className,
      disabled: isLoading || props.disabled,
      size: size ? sizeMap[size] : undefined,
      style: style as React.CSSProperties | undefined,
      variant: variantMap[variant],
    }

    return (
      <Button ref={ref} {...buttonProps}>
        {isLoading ? (
          <>
            <Spinner data-testid="ol-spinner" />
            {loadingLabel ?? t('loading')}
          </>
        ) : (
          <>
            {typeof leadingIcon === 'string' ? (
              <MaterialIcon type={leadingIcon} />
            ) : (
              leadingIcon
            )}
            <span>{children}</span>
            {typeof trailingIcon === 'string' ? (
              <MaterialIcon type={trailingIcon} />
            ) : (
              trailingIcon
            )}
          </>
        )}
      </Button>
    )
  }
)
ShadcnButton.displayName = 'ShadcnButton'

export default ShadcnButton
