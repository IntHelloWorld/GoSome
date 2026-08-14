import { useTranslation } from 'react-i18next'
import DownloadPDF from './download-pdf'
import DownloadSource from './download-source'

export default function DownloadMenu() {
  const { t } = useTranslation()

  return (
    <>
      <h4 className="tw:mt-0">{t('download')}</h4>
      <ul className="nav-downloads tw:list-none tw:p-0 tw:text-center">
        <li>
          <DownloadSource />
        </li>
        <li>
          <DownloadPDF />
        </li>
      </ul>
    </>
  )
}
