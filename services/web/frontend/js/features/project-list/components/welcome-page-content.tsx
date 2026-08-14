import { useProjectListContext } from '@/features/project-list/context/project-list-context'
import DashApiError from '@/features/project-list/components/dash-api-error'
import UserNotifications from '@/features/project-list/components/notifications/user-notifications'
import WelcomeMessage from '@/features/project-list/components/welcome-message'

export default function WelcomePageContent() {
  const { error } = useProjectListContext()

  return (
    <div className="project-list-welcome-wrapper">
      {error ? <DashApiError /> : ''}
      <div className="tw:mx-auto tw:w-full tw:px-3 tw:md:w-5/6 tw:md:px-0 tw:lg:w-2/3">
        <div>
          <UserNotifications />
        </div>
        <WelcomeMessage />
      </div>
    </div>
  )
}
