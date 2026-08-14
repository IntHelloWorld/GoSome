import { useTranslation } from 'react-i18next'
import EmailCell from './cell'

function Header() {
  const { t } = useTranslation()

  return (
    <>
      <div className="tw:hidden tw:grid-cols-12 tw:sm:grid">
        <div className="tw:col-span-4">
          <EmailCell>
            <strong>{t('email')}</strong>
          </EmailCell>
        </div>
        <div className="tw:col-span-8">
          <EmailCell>
            <strong>{t('institution_and_role')}</strong>
          </EmailCell>
        </div>
      </div>
      <div className="horizontal-divider tw:hidden tw:sm:block" />
      <div className="horizontal-divider tw:hidden tw:sm:block" />
    </>
  )
}

export default Header
