import { useUserSettingsContext } from '@/shared/context/user-settings-context'
import { useEffect } from 'react'
import { useActiveOverallTheme } from './use-active-overall-theme'

const OVERALL_THEME_COOKIE = 'ol-overall-theme'

export default function useThemedPage(featureFlag?: string) {
  const activeOverallTheme = useActiveOverallTheme(featureFlag)
  const {
    userSettings: { overallTheme },
  } = useUserSettingsContext()

  useEffect(() => {
    // Sets the body's data-theme attribute for theming
    document.body.dataset.theme = activeOverallTheme
  }, [activeOverallTheme])

  useEffect(() => {
    document.cookie = `${OVERALL_THEME_COOKIE}=${overallTheme}; Path=/; Max-Age=31536000; SameSite=Lax`
  }, [overallTheme])
}
