import { UseAsyncReturnType } from '../../../../../shared/hooks/use-async'
import { getUserFacingMessage } from '../../../../../infrastructure/fetch-json'
import Notification from '@/shared/components/shadcn/notification'

type LayoutProps = {
  children: React.ReactNode
  isError: UseAsyncReturnType['isError']
  error: UseAsyncReturnType['error']
}

function Layout({ isError, error, children }: LayoutProps) {
  return (
    <div className="affiliations-table-row-highlighted">
      <div className="tw:grid tw:grid-cols-1 tw:lg:grid-cols-12">
        {children}
      </div>
      {isError && (
        <Notification
          type="error"
          content={getUserFacingMessage(error) ?? ''}
        />
      )}
    </div>
  )
}

export default Layout
