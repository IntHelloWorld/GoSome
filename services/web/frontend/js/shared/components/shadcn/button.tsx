import { forwardRef } from 'react'
import { useTranslation } from 'react-i18next'
import MaterialIcon from '@/shared/components/material-icon'
import type { ButtonProps as LegacyButtonProps } from '@/shared/components/types/button-props'
import {
  Button,
  type ButtonProps as ShadcnButtonProps,
} from '@/shared/components/ui/button'
import { cn } from '@/lib/utils'

const variantMap: Record<
  NonNullable<LegacyButtonProps['variant']>,
  NonNullable<ShadcnButtonProps['variant']>
> = {
  primary: 'primary',
  secondary: 'secondary',
  ghost: 'ghost',
  danger: 'destructive',
  'danger-ghost': 'destructiveGhost',
  premium: 'premium',
  'premium-secondary': 'premiumSecondary',
  link: 'link',
}

const sizeMap: Record<
  NonNullable<LegacyButtonProps['size']>,
  NonNullable<ShadcnButtonProps['size']>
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
    const content = (
      <span
        aria-hidden={isLoading || undefined}
        className={cn(
          'tw-inline-flex tw-items-center tw-gap-2',
          isLoading && 'tw-opacity-0'
        )}
      >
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
      </span>
    )
    const buttonProps = {
      ...props,
      'aria-pressed': props['aria-pressed'] ?? active ?? undefined,
      className: cn('tw-relative', className),
      disabled: isLoading || props.disabled,
      size: size ? sizeMap[size] : undefined,
      style: style as React.CSSProperties | undefined,
      variant: variantMap[variant],
    }

    return (
      <Button ref={ref} {...buttonProps}>
        {isLoading ? (
          <>
            <span
              aria-hidden="true"
              className="tw-absolute tw-size-4 tw-animate-spin tw-rounded-full tw-border-2 tw-border-solid tw-border-current tw-border-r-transparent"
              data-testid="ol-spinner"
            />
            <span className="tw-sr-only">{loadingLabel ?? t('loading')}</span>
          </>
        ) : null}
        {content}
      </Button>
    )
  }
)
ShadcnButton.displayName = 'ShadcnButton'

export default ShadcnButton
