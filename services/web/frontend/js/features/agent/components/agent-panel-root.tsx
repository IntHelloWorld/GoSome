import { lazy, Suspense } from 'react'
import LoadingSpinner from '@/shared/components/loading-spinner'

const AgentPanel = lazy(() => import('./agent-panel'))

export default function AgentPanelRoot() {
  return (
    <Suspense fallback={<LoadingSpinner delay={500} />}>
      <AgentPanel />
    </Suspense>
  )
}
