import { useTranslation } from 'react-i18next'
import MaterialIcon from '@/shared/components/material-icon'

function ShareProjectButton({ onClick }: { onClick: () => void }) {
  const { t } = useTranslation()

  return (
    <div className="toolbar-item">
      <button
        type="button"
        className="btn-full-height tw:border-0 tw:bg-transparent"
        onClick={onClick}
      >
        <MaterialIcon type="group_add" className="tw:align-middle" />
        <p className="toolbar-label">{t('share')}</p>
      </button>
      <div id="toolbar-cio-share" className="toolbar-cio-tooltip" />
    </div>
  )
}

export default ShareProjectButton
