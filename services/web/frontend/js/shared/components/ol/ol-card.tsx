import { FC } from 'react'
import { Card, CardContent } from '@/shared/components/ui/card'

type OLCardProps = {
  children:
    | React.ReactNode
    | ((Component: typeof CardContent) => React.ReactElement)
  className?: string
  'data-testid'?: string
}

const OLCard: FC<OLCardProps> = ({ children, className, ...rest }) => {
  return (
    <Card className={className} {...rest}>
      {typeof children === 'function' ? (
        children(CardContent)
      ) : (
        <CardContent>{children}</CardContent>
      )}
    </Card>
  )
}

export default OLCard
