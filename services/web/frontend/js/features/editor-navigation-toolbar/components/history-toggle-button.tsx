import { useTranslation } from 'react-i18next'
import AppIcon from '@/shared/components/app-icon'

function HistoryToggleButton({ onClick }: { onClick: () => void }) {
  const { t } = useTranslation()

  return (
    <div className="toolbar-item">
      <button
        type="button"
        className="btn-full-height tw:border-0 tw:bg-transparent"
        onClick={onClick}
      >
        <AppIcon name="history" className="tw:align-middle" />
        <p className="toolbar-label">{t('history')}</p>
      </button>
      <div id="toolbar-cio-history" className="toolbar-cio-tooltip" />
    </div>
  )
}

export default HistoryToggleButton
