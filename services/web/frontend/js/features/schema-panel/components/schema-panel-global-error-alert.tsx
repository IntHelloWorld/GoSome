import React, { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { useGlobalAlertsContainer } from '@/features/ide-react/context/global-alerts-context'
import OLNotification from '@/shared/components/ol/ol-notification'
import { useProjectBlocks } from '@/features/composer/context/project-blocks-context'

export const SchemaPanelGlobalErrorAlert: React.FC = () => {
  const { t } = useTranslation()
  const globalAlertsContainer = useGlobalAlertsContainer()
  const { getAllSummaries } = useProjectBlocks()
  const [activeErrorKey, setActiveErrorKey] = useState<string | null>(null)
  const [isVisible, setIsVisible] = useState(false)

  const latestError = useMemo<{ key: string; message: string } | null>(() => {
    const latestSummaryError = getAllSummaries()
      .filter(summary => !!summary.errorTarget)
      .sort((a, b) => {
        const aTime = new Date(a.updatedAt || a.createdAt || 0).getTime()
        const bTime = new Date(b.updatedAt || b.createdAt || 0).getTime()
        return bTime - aTime
      })[0]

    if (!latestSummaryError) {
      return null
    }

    return {
      key: `${latestSummaryError.paragraphId}:${latestSummaryError.errorTarget || 'unknown'}:${new Date(latestSummaryError.updatedAt || latestSummaryError.createdAt || 0).getTime()}`,
      message:
        latestSummaryError.errorTarget === 'document'
          ? t('schema_panel_error_generating_document')
          : t('schema_panel_error_generating_summary'),
    }
  }, [getAllSummaries, t])

  useEffect(() => {
    if (!latestError || latestError.key === activeErrorKey) {
      return
    }

    setActiveErrorKey(latestError.key)
    setIsVisible(true)
  }, [activeErrorKey, latestError])

  useEffect(() => {
    if (!isVisible) {
      return
    }

    const timeout = window.setTimeout(() => {
      setIsVisible(false)
    }, 4000)

    return () => {
      window.clearTimeout(timeout)
    }
  }, [isVisible, activeErrorKey])

  if (!globalAlertsContainer || !latestError || !isVisible) {
    return null
  }

  return createPortal(
    <OLNotification
      type="error"
      content={<strong>{latestError.message}</strong>}
      isDismissible
      onDismiss={() => setIsVisible(false)}
    />,
    globalAlertsContainer
  )
}
