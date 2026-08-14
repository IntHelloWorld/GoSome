import { FC } from 'react'
import PageContentCard from '@/shared/components/shadcn/page-content-card'
import { cn } from '@/lib/utils'

const OLPageContentCard: FC<
  React.PropsWithChildren<{ className?: string }>
> = ({ children, className }) => {
  return (
    <PageContentCard className={cn('page-content-card', className)}>
      {children}
    </PageContentCard>
  )
}

export default OLPageContentCard
