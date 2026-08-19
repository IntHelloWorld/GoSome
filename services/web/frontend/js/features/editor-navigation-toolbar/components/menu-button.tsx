import { useTranslation } from 'react-i18next'
import AppIcon from '@/shared/components/app-icon'

function MenuButton({ onClick }: { onClick: () => void }) {
  const { t } = useTranslation()

  return (
    <div className="toolbar-item">
      <button
        type="button"
        className="btn-full-height tw:border-0 tw:bg-transparent"
        onClick={onClick}
      >
        <AppIcon name="menu" className="editor-menu-icon tw:align-middle" />
        <p className="toolbar-label">{t('menu')}</p>
      </button>
    </div>
  )
}

export default MenuButton
