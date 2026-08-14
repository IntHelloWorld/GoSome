import { forwardRef } from 'react'
import { ButtonGroup } from '@/shared/components/ui/button-group'

type OLButtonGroupProps = React.HTMLAttributes<HTMLElement> & {
  as?: React.ElementType
  vertical?: boolean
}

const OLButtonGroup = forwardRef<HTMLDivElement, OLButtonGroupProps>(
  ({ as: _as, vertical = false, ...props }, ref) => (
    <ButtonGroup
      ref={ref}
      orientation={vertical ? 'vertical' : 'horizontal'}
      {...props}
    />
  )
)

OLButtonGroup.displayName = 'OLButtonGroup'

export default OLButtonGroup
