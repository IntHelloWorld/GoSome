import { Slot } from '@radix-ui/react-slot'
import { cva, type VariantProps } from 'class-variance-authority'
import { forwardRef } from 'react'
import { cn } from '@/lib/utils'

const buttonVariants = cva(
  'tw-inline-flex tw-items-center tw-justify-center tw-gap-2 tw-whitespace-nowrap tw-rounded-md tw-text-sm tw-font-medium tw-transition-colors focus-visible:tw-outline-none focus-visible:tw-ring-2 focus-visible:tw-ring-ring focus-visible:tw-ring-offset-2 focus-visible:tw-ring-offset-background disabled:tw-pointer-events-none disabled:tw-opacity-50',
  {
    variants: {
      variant: {
        primary:
          'tw-bg-primary tw-text-primary-foreground hover:tw-bg-primary-hover',
        secondary:
          'tw-border tw-border-solid tw-border-input tw-bg-secondary tw-text-secondary-foreground hover:tw-bg-secondary-hover',
        ghost:
          'tw-text-foreground hover:tw-bg-secondary-hover hover:tw-text-secondary-foreground',
        destructive:
          'tw-bg-destructive tw-text-destructive-foreground hover:tw-bg-destructive-hover',
        destructiveGhost: 'tw-text-destructive hover:tw-bg-destructive-muted',
        premium:
          'tw-bg-[var(--blue-70)] tw-text-[var(--white)] hover:tw-bg-[var(--blue-60)]',
        premiumSecondary:
          'tw-border tw-border-solid tw-border-[var(--blue-60)] tw-bg-background tw-text-[var(--blue-60)] hover:tw-bg-[var(--bg-info-03)]',
        link: 'tw-text-primary tw-underline-offset-4 hover:tw-underline',
      },
      size: {
        default: 'tw-h-10 tw-px-4 tw-py-2',
        sm: 'tw-h-8 tw-rounded-sm tw-px-3 tw-text-xs',
        lg: 'tw-h-12 tw-px-6',
        icon: 'tw-size-10',
      },
    },
    defaultVariants: {
      variant: 'primary',
      size: 'default',
    },
  }
)

export interface ButtonProps
  extends
    React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean
}

const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Component = asChild ? Slot : 'button'

    return (
      <Component
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    )
  }
)
Button.displayName = 'Button'

export { Button, buttonVariants }
