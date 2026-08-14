import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import bannerImage from '../../../images/inr-banner.png'
import usePersistedState from '../../../../../shared/hooks/use-persisted-state'
import * as eventTracking from '../../../../../infrastructure/event-tracking'
import {
  ShadcnModal,
  ShadcnModalBody,
  ShadcnModalFooter,
  ShadcnModalHeader,
  ShadcnModalTitle,
} from '@/shared/components/shadcn/modal'
import Button from '@/shared/components/shadcn/button'

export default function INRBanner() {
  const { t } = useTranslation()
  const [dismissedUntil, setDismissedUntil] = usePersistedState<
    Date | undefined
  >(`has_dismissed_inr_banner_until`)
  const viewEventSent = useRef<boolean>(false)

  // Only used by 'modal' variant
  const [showModal, setShowModal] = useState(true)

  useEffect(() => {
    if (dismissedUntil && new Date(dismissedUntil) > new Date()) {
      return
    }
    if (!viewEventSent.current) {
      eventTracking.sendMB('promo-prompt', {
        location: 'dashboard-modal',
        name: 'geo-pricing',
        content: 'modal',
        country: 'IN',
      })
      viewEventSent.current = true
    }
  }, [dismissedUntil])

  const handleClick = useCallback(() => {
    eventTracking.sendMB('promo-click', {
      location: 'dashboard-modal',
      name: 'geo-pricing',
      content: 'modal',
      type: 'click',
      country: 'IN',
    })

    setShowModal(false)

    window.open('/user/subscription/plans')
  }, [])

  const bannerDismissed = useCallback(() => {
    eventTracking.sendMB('promo-dismiss', {
      location: 'dashboard-modal',
      name: 'geo-pricing',
      content: 'modal',
      type: 'click',
      country: 'IN',
    })
    const until = new Date()
    until.setDate(until.getDate() + 30) // 30 days
    setDismissedUntil(until)
  }, [setDismissedUntil])

  const handleHide = useCallback(() => {
    setShowModal(false)
    bannerDismissed()
  }, [bannerDismissed])

  const handleMaybeLater = useCallback(() => {
    eventTracking.sendMB('promo-click', {
      location: 'dashboard-modal',
      name: 'geo-pricing',
      content: 'modal',
      type: 'pause',
      country: 'IN',
    })
    setShowModal(false)
    const until = new Date()
    until.setDate(until.getDate() + 1) // 1 day
    setDismissedUntil(until)
  }, [setDismissedUntil])

  if (dismissedUntil && new Date(dismissedUntil) > new Date()) {
    return null
  }

  return (
    <ShadcnModal
      show={showModal}
      onHide={handleHide}
      closeOnInteractOutside={false}
    >
      <ShadcnModalHeader>
        <ShadcnModalTitle>{t('inr_discount_modal_title')}</ShadcnModalTitle>
      </ShadcnModalHeader>
      <ShadcnModalBody>
        <p>
          <img
            alt={t('inr_discount_modal_title')}
            src={bannerImage}
            style={{
              width: '100%',
            }}
          />
        </p>
        <p>{t('inr_discount_modal_info')}</p>
      </ShadcnModalBody>
      <ShadcnModalFooter>
        <Button variant="secondary" onClick={handleMaybeLater}>
          {t('maybe_later')}
        </Button>
        <Button variant="primary" onClick={handleClick}>
          {t('get_discounted_plan')}
        </Button>
      </ShadcnModalFooter>
    </ShadcnModal>
  )
}
