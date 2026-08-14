import { useTranslation } from 'react-i18next'
import Notification from '@/shared/components/shadcn/notification'

export default function DashApiError() {
  const { t } = useTranslation()
  return (
    <div className="tw:mx-auto tw:mt-5 tw:w-full tw:max-w-4xl tw:px-4">
      <Notification
        ariaLive="polite"
        content={t('generic_something_went_wrong')}
        type="error"
      />
    </div>
  )
}
