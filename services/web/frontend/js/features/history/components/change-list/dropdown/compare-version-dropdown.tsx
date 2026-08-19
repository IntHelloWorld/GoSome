import ActionsDropdown from './actions-dropdown'
import AppIcon from '../../../../../shared/components/app-icon'
import { useTranslation } from 'react-i18next'

type CompareVersionDropdownProps = {
  children: React.ReactNode
  id: string
  isOpened: boolean
  setIsOpened: (isOpened: boolean) => void
}

function CompareVersionDropdown({
  children,
  id,
  isOpened,
  setIsOpened,
}: CompareVersionDropdownProps) {
  const { t } = useTranslation()
  return (
    <ActionsDropdown
      id={id}
      isOpened={isOpened}
      setIsOpened={setIsOpened}
      tooltipDescription={t('compare')}
      iconTag={
        <AppIcon
          name="align_space_even"
          className="history-dropdown-icon"
          accessibilityLabel={t('compare')}
        />
      }
    >
      {children}
    </ActionsDropdown>
  )
}

export default CompareVersionDropdown
