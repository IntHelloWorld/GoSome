import { FC } from 'react'
import SplitTestBadge from '@/shared/components/split-test-badge'
import { useTranslation } from 'react-i18next'
import OLTooltip from '@/shared/components/ol/ol-tooltip'
import OLCloseButton from '@/shared/components/ol/ol-close-button'

// TODO ide-redesign-cleanup: Remove this component and only use RailPanelHeader
export const PanelHeading: FC<
  React.PropsWithChildren<{
    title: string
    splitTestName?: string
    children?: React.ReactNode
    handleClose(): void
  }>
> = ({ title, splitTestName, children, handleClose }) => {
  const { t } = useTranslation()

  return (
    <div className="panel-heading">
      <div className="panel-heading-label">
        <span>{title}</span>
        {splitTestName && (
          <SplitTestBadge
            splitTestName={splitTestName}
            displayOnVariants={['enabled']}
          />
        )}
      </div>

      {children}
      <OLTooltip
        id="close-panel"
        description={t('close')}
        overlayProps={{ placement: 'bottom' }}
      >
        <OLCloseButton
          className="panel-heading-close-button"
          onClick={handleClose}
        />
      </OLTooltip>
    </div>
  )
}
