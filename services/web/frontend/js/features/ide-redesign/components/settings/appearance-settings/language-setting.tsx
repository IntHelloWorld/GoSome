import getMeta from '@/utils/meta'
import { location } from '@/shared/components/location'
import { useTranslation } from 'react-i18next'
import DropdownSetting from '../dropdown-setting'

const LANGUAGE_COOKIE_MAX_AGE = 365 * 24 * 60 * 60

export default function LanguageSetting() {
  const { t } = useTranslation()
  const {
    currentLangCode,
    languageCookieName,
    supportedLngs,
    translatedLanguages,
  } = getMeta('ol-i18n')
  const options = supportedLngs.map(lngCode => ({
    value: lngCode,
    label: translatedLanguages[lngCode],
  }))

  const changeLanguage = (languageCode: string) => {
    document.cookie = `${languageCookieName}=${encodeURIComponent(
      languageCode
    )}; Max-Age=${LANGUAGE_COOKIE_MAX_AGE}; Path=/; SameSite=Lax`
    location.reload()
  }

  return (
    <DropdownSetting
      id="language"
      label={t('language')}
      description={t('select_a_language')}
      options={options}
      onChange={changeLanguage}
      value={currentLangCode}
      disabled={options.length < 2}
      translateOptions="no"
    />
  )
}
