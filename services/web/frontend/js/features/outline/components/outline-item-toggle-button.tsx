import { memo, type Dispatch, type SetStateAction } from 'react'
import { useTranslation } from 'react-i18next'
import AppIcon from '@/shared/components/app-icon'

export const OutlineItemToggleButton = memo<{
  expanded: boolean
  setExpanded: Dispatch<SetStateAction<boolean>>
}>(({ expanded, setExpanded }) => {
  const { t } = useTranslation()

  return (
    <button
      className="outline-item-expand-collapse-btn"
      onClick={() => setExpanded(value => !value)}
      aria-label={expanded ? t('collapse') : t('expand')}
    >
      <AppIcon
        name={expanded ? 'keyboard_arrow_down' : 'keyboard_arrow_right'}
        className="outline-caret-icon"
      />
    </button>
  )
})
OutlineItemToggleButton.displayName = 'OutlineItemToggleButton'
