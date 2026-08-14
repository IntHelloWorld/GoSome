import { forwardRef, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/shared/components/ui/button'
import { Spinner } from '@/shared/components/ui/spinner'

type DSButtonProps = Omit<
  React.ButtonHTMLAttributes<HTMLButtonElement>,
  'children'
> & {
  active?: boolean
  children?: ReactNode
  href?: string
  isLoading?: boolean
  leadingIcon?: ReactNode
  loadingLabel?: string
  size?: 'sm' | 'lg'
  target?: string
  rel?: string
  trailingIcon?: ReactNode
  variant?: 'primary' | 'secondary' | 'tertiary' | 'danger'
}

const variantMap = {
  primary: 'default',
  secondary: 'outline',
  tertiary: 'ghost',
  danger: 'destructive',
} as const

const DSButton = forwardRef<HTMLButtonElement, DSButtonProps>(
  (
    {
      active,
      children,
      disabled,
      href,
      isLoading = false,
      leadingIcon,
      loadingLabel,
      onClick,
      rel,
      target,
      trailingIcon,
      variant = 'primary',
      ...props
    },
    ref
  ) => {
    const { t } = useTranslation()
    const isDisabled = isLoading || disabled
    const content = isLoading ? (
      <>
        <Spinner />
        {loadingLabel ?? t('loading')}
      </>
    ) : (
      <>
        {leadingIcon}
        {children}
        {trailingIcon}
      </>
    )

    if (href) {
      return (
        <Button
          asChild
          aria-disabled={isDisabled || undefined}
          data-ol-loading={isLoading}
          variant={variantMap[variant]}
          {...props}
        >
          <a
            href={href}
            rel={rel}
            target={target}
            onClick={event => {
              if (isDisabled) {
                event.preventDefault()
                return
              }
              onClick?.(event as unknown as React.MouseEvent<HTMLButtonElement>)
            }}
          >
            {content}
          </a>
        </Button>
      )
    }

    return (
      <Button
        ref={ref}
        aria-pressed={props['aria-pressed'] ?? active ?? undefined}
        data-ol-loading={isLoading}
        disabled={isDisabled}
        onClick={onClick}
        variant={variantMap[variant]}
        {...props}
      >
        {content}
      </Button>
    )
  }
)

DSButton.displayName = 'DSButton'

export default DSButton
