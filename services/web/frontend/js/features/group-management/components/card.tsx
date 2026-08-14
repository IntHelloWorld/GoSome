import { useTranslation } from 'react-i18next'
import getMeta from '@/utils/meta'
import useWaitForI18n from '@/shared/hooks/use-wait-for-i18n'
import IconButton from '@/shared/components/button/icon-button'
import { Card as ShadcnCard, CardContent } from '@/shared/components/ui/card'

type CardProps = {
  children: React.ReactNode
}

function Card({ children }: CardProps) {
  const { t } = useTranslation()
  const groupName = getMeta('ol-groupName')
  const { isReady } = useWaitForI18n()

  if (!isReady) {
    return null
  }

  return (
    <div className="tw:mx-auto tw:w-full tw:px-3">
      <div className="tw:mx-auto tw:w-full tw:md:w-1/2 tw:xl:w-1/3">
        <div
          className="tw:mb-6 tw:flex tw:items-center tw:gap-4"
          data-testid="group-heading"
        >
          <IconButton
            variant="ghost"
            href="/user/subscription"
            size="lg"
            icon="arrow_back"
            accessibilityLabel={t('back_to_subscription')}
          />
          <h1 className="tw:m-0 tw:break-all tw:text-2xl tw:font-semibold tw:tracking-tight">
            {groupName || t('group_subscription')}
          </h1>
        </div>
        <ShadcnCard>
          <CardContent>{children}</CardContent>
        </ShadcnCard>
      </div>
    </div>
  )
}

export default Card
