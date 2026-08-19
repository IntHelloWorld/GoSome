import OLBadge from '@/shared/components/ol/ol-badge'
import OLButton from '@/shared/components/ol/ol-button'
import OLCloseButton from '@/shared/components/ol/ol-close-button'
import OLCol from '@/shared/components/ol/ol-col'
import OLRow from '@/shared/components/ol/ol-row'
import AppIcon, { type AppIconName } from '@/shared/components/app-icon'
import { PropsWithChildren } from 'react'
import { Trans, useTranslation } from 'react-i18next'

type IconListItemProps = PropsWithChildren<{
  icon: AppIconName
}>

function IconListItem({ icon, children }: IconListItemProps) {
  return (
    <li className="tw:flex tw:items-center">
      <div className="tw:shrink-0">
        <AppIcon name={icon} />
      </div>
      <div className="tw:ms-2 tw:grow">{children}</div>
    </li>
  )
}

type PlansLinkProps = {
  itmCampaign: string
  onClick?: React.MouseEventHandler<HTMLAnchorElement>
}
function PlansLink({
  children,
  itmCampaign,
  onClick,
}: PropsWithChildren<PlansLinkProps>) {
  return (
    <a
      key="compare_plans_link"
      href={`/user/subscription/choose-your-plan?itm-campaign=${itmCampaign}`}
      target="_blank"
      rel="noreferrer"
      onClick={onClick}
    >
      {children}
      <AppIcon name="open_in_new" />
    </a>
  )
}

type UpgradePromptProps = {
  title: string
  summary: string
  onClose: () => void
  planPricing: { student: string; standard: string }
  itmCampaign: string
  isStudent?: boolean
  onClickInfoLink?: React.MouseEventHandler<HTMLAnchorElement>
  onClickPaywall?: React.MouseEventHandler<HTMLAnchorElement>
}

export function UpgradePrompt({
  title,
  summary,
  onClose,
  planPricing,
  itmCampaign,
  isStudent = false,
  onClickInfoLink,
  onClickPaywall,
}: UpgradePromptProps) {
  const { t } = useTranslation()
  const planPrice = isStudent ? planPricing.student : planPricing.standard
  const planCode = isStudent
    ? 'student_free_trial_7_days'
    : 'collaborator_free_trial_7_days'

  return (
    <div className="upgrade-prompt tw:mx-auto tw:w-full tw:max-w-(--tw-breakpoint-xl)">
      <OLRow className="tw:justify-end">
        <OLCloseButton onClick={() => onClose()} />
      </OLRow>
      <OLRow className="tw:text-center">
        <h2 className="upgrade-prompt-title tw:my-0">{title}</h2>
        <p className="upgrade-prompt-summary">{summary}</p>
      </OLRow>
      <OLRow className="tw:gap-y-3">
        <OLCol md={6} className="upgrade-prompt-card-container">
          <div className="upgrade-prompt-card upgrade-prompt-card-premium">
            <OLRow className="tw:justify-between">
              <OLCol>
                <h3>{isStudent ? t('student') : t('standard')}</h3>
              </OLCol>
              <OLCol xs="auto">
                <OLBadge className="badge-premium-gradient">
                  {t('recommended')}
                </OLBadge>
              </OLCol>
            </OLRow>
            <OLRow>
              <p className="upgrade-prompt-price">
                <span className="upgrade-prompt-price-number">{planPrice}</span>{' '}
                {t('per_month')}
              </p>
            </OLRow>
            <OLRow>
              <ul className="upgrade-prompt-list">
                <IconListItem icon="hourglass_top">
                  {t('24x_more_compile_time')}
                </IconListItem>
                <IconListItem icon="group_add">
                  {t('collabs_per_proj', { collabcount: isStudent ? 6 : 10 })}
                </IconListItem>
                <IconListItem icon="history">
                  {t('unlimited_document_history')}
                </IconListItem>
              </ul>
            </OLRow>
            <OLRow className="tw:mt-auto">
              <OLButton
                variant="premium"
                href={`/user/subscription/new?planCode=${planCode}&itm-campaign=${itmCampaign}`}
                onClick={onClickPaywall}
                target="_blank"
                rel="noreferrer"
              >
                {t('try_for_free')}
              </OLButton>
            </OLRow>
          </div>
        </OLCol>
        <OLCol md={6} className="upgrade-prompt-card-container">
          <div className="upgrade-prompt-card upgrade-prompt-card-free">
            <OLRow>
              <h3>{t('free')}</h3>
            </OLRow>
            <OLRow>
              <p className="upgrade-prompt-price">
                {/* Invisible span here to hold the correct height to match a card with a price */}
                <span className="upgrade-prompt-price-number tw:invisible" />
                {t('your_current_plan')}
              </p>
            </OLRow>
            <OLRow>
              <ul className="upgrade-prompt-list">
                <IconListItem icon="hourglass_bottom">
                  {t('basic_compile_time')}
                </IconListItem>
                <IconListItem icon="person">
                  {t('collabs_per_proj_single', { collabcount: 1 })}
                </IconListItem>
                <IconListItem icon="history_off">
                  {t('limited_document_history')}
                </IconListItem>
              </ul>
            </OLRow>
            <OLRow className="tw:mt-auto">
              <OLButton variant="secondary" onClick={() => onClose()}>
                {t('continue_with_free_plan')}
              </OLButton>
            </OLRow>
          </div>
        </OLCol>
      </OLRow>
      <OLRow className="tw:text-center">
        <p className="upgrade-prompt-all-plans">
          {/* eslint-disable react/jsx-key */}
          <Trans
            i18nKey="compare_all_plans"
            components={[
              <PlansLink onClick={onClickInfoLink} itmCampaign={itmCampaign} />,
            ]}
          />
          {/* eslint-disable react/jsx-key */}
        </p>
      </OLRow>
    </div>
  )
}
