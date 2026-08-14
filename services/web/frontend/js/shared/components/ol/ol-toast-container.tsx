import { CSSProperties, FC } from 'react'
import { cn } from '@/lib/utils'

type OLToastContainerProps = {
  style?: CSSProperties
  className?: string
}

export const OLToastContainer: FC<
  React.PropsWithChildren<OLToastContainerProps>
> = ({ children, className, style }) => {
  return (
    <div className={cn('toast-container', className)} style={style}>
      {children}
    </div>
  )
}
