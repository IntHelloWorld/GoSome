import { forwardRef } from 'react'
import type { ButtonProps } from '@/shared/components/types/button-props'
import ShadcnButton, {
  sizeMap,
  variantMap,
} from '@/shared/components/shadcn/button'
import ShadcnLinkButton from '@/shared/components/shadcn/link-button'

const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      children,
      download,
      href,
      rel,
      size,
      target,
      variant = 'primary',
      ...props
    },
    ref
  ) => {
    if (href) {
      return (
        <ShadcnLinkButton
          className={props.className}
          download={download}
          href={href}
          id={props.id}
          onClick={
            props.onClick as unknown as React.MouseEventHandler<HTMLAnchorElement>
          }
          rel={rel}
          size={size ? sizeMap[size] : undefined}
          target={target}
          variant={variantMap[variant]}
        >
          {children}
        </ShadcnLinkButton>
      )
    }

    return (
      <ShadcnButton
        {...props}
        ref={ref}
        size={size}
        variant={variant}
      >
        {children}
      </ShadcnButton>
    )
  }
)
Button.displayName = 'Button'

export default Button
