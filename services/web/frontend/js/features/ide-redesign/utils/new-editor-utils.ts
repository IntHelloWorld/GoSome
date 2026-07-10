import { useUserSettingsContext } from '@/shared/context/user-settings-context'

export const canUseNewEditor = () => {
  return true
}

export const useIsNewEditorEnabled = () => {
  return true
}

export const useShouldShowNewEditorIntro = () => {
  const { userSettings } = useUserSettingsContext()
  return userSettings.showNewEditorIntro
}
