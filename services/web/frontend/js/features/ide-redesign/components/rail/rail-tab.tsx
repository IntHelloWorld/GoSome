import Tooltip from '@/shared/components/shadcn/tooltip'
import MaterialIcon from '@/shared/components/material-icon'
import classNames from 'classnames'
import { forwardRef, ReactElement } from 'react'
import { RailElement } from '../../utils/rail-types'
import { TabsTrigger } from '@/shared/components/shadcn/tabs'

const RailTab = forwardRef<
  HTMLElement,
  {
    icon: RailElement['icon']
    eventKey: string
    open: boolean
    indicator?: ReactElement
    title: string
    disabled?: boolean
    onClick?: React.MouseEventHandler<HTMLButtonElement>
  }
>(
  ({ icon, eventKey, open, indicator, title, disabled = false, onClick }, ref) => {
    return (
      <Tooltip
        id={`rail-tab-tooltip-${eventKey}`}
        description={title}
        overlayProps={{ delay: 0, placement: 'right' }}
      >
        <TabsTrigger
          ref={ref}
          value={eventKey}
          className={classNames('ide-rail-tab-link', {
            'open-rail': open,
          })}
          disabled={disabled}
          onClick={onClick}
        >
          <RailTabIcon icon={icon} title={title} open={open} />
          {indicator}
        </TabsTrigger>
      </Tooltip>
    )
  }
)

const RailTabIcon = ({
  icon,
  title,
  open,
}: {
  icon: RailElement['icon']
  title: string
  open: boolean
}) => {
  if (typeof icon === 'string') {
    return open ? (
      <MaterialIcon
        type={icon}
        className="ide-rail-tab-link-icon"
        accessibilityLabel={title}
      />
    ) : (
      <MaterialIcon
        type={icon}
        className="ide-rail-tab-link-icon"
        unfilled
        accessibilityLabel={title}
      />
    )
  } else {
    const Component = icon
    return <Component open={open} title={title} />
  }
}

RailTab.displayName = 'RailTab'

export default RailTab
