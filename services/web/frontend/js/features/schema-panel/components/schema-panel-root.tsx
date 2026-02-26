import React, { FC, lazy, Suspense } from 'react'
import LoadingSpinner from '@/shared/components/loading-spinner'

const SchemaPanelContainer = lazy(() => import('./schema-panel-container'))

export const SchemaPanelRoot: FC = () => {
  return (
    <Suspense fallback={<LoadingSpinner delay={500} />}>
      <SchemaPanelContainer />
    </Suspense>
  )
}
