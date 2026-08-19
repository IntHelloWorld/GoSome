import { useTranslation } from 'react-i18next'
import { Card, CardContent } from '@/shared/components/ui/card'
import Button from '@/shared/components/button/button'
import AppIcon, { type AppIconName } from '@/shared/components/app-icon'
import getMeta from '@/utils/meta'
import IconButton from '@/shared/components/button/icon-button'
import classnames from 'classnames'

type RequestStatusProps = {
  icon: AppIconName
  title: string
  content?: React.ReactNode
  variant?: 'primary' | 'danger'
}

function RequestStatus({ icon, title, content, variant }: RequestStatusProps) {
  const { t } = useTranslation()
  const groupName = getMeta('ol-groupName')

  return (
    <div className="tw:mx-auto tw:w-full tw:px-3">
      <div className="tw:mx-auto tw:w-full tw:md:w-3/4 tw:lg:w-7/12 tw:xl:w-1/2 tw:2xl:w-5/12">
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
        <Card>
          <CardContent className="tw:grid tw:gap-3">
            <div
              className={classnames(
                'tw:mx-auto tw:flex tw:size-16 tw:items-center tw:justify-center tw:rounded-full tw:bg-muted tw:[&_.app-icon]:text-3xl',
                {
                  'tw:bg-primary/10 tw:text-primary': variant === 'primary',
                  'tw:bg-destructive/10 tw:text-destructive':
                    variant === 'danger',
                }
              )}
            >
              <AppIcon name={icon} />
            </div>
            <div className="tw:grid tw:gap-2 tw:text-center">
              <h2
                className="tw:mb-0 tw:text-lg tw:font-semibold tw:tracking-tight"
                data-testid="title"
              >
                {title}
              </h2>
              {content && (
                <div className="tw:text-muted-foreground">{content}</div>
              )}
            </div>
            <div className="tw:text-center">
              <Button variant="secondary" href="/user/subscription">
                {t('go_to_subscriptions')}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

export default RequestStatus
