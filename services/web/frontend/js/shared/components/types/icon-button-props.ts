import type { AppIconName } from '@/shared/components/app-icon'
import { ButtonProps } from './button-props'

type BaseIconButtonProps = ButtonProps & {
  accessibilityLabel?: string
  type?: 'button' | 'submit' | 'reset'
}

type IconButtonPropsWithIcon = BaseIconButtonProps & {
  icon: AppIconName
}

export type IconButtonProps = IconButtonPropsWithIcon
