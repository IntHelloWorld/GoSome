import AppIcon, { AppIconProps } from '@/shared/components/app-icon'

export const LinkedFileIcon = (
  props: Omit<AppIconProps, 'name' | 'modifier' | 'className' | 'ref'>
) => {
  return (
    <AppIcon
      name="open_in_new"
      modifier="rotate-180"
      className="linked-file-icon tw:align-middle"
      {...props}
    />
  )
}
