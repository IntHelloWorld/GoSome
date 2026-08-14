import type { HTMLAttributes } from 'react'
import { Card, CardContent } from '@/shared/components/ui/card'

function PageContentCard({
  className,
  children,
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <Card className={className} {...props}>
      <CardContent>{children}</CardContent>
    </Card>
  )
}

export default PageContentCard
