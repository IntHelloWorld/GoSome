import { ReactNode, useCallback, useEffect, useState } from 'react'
import type { NotificationType } from '../notification'
import ShadcnNotification from '@/shared/components/shadcn/notification'

export type OLToastProps = {
  type: NotificationType
  className?: string
  title?: string
  content: string | ReactNode
  isDismissible?: boolean
  onDismiss?: () => void
  autoHide?: boolean
  delay?: number
}

export const OLToast = ({
  type = 'info',
  className,
  content,
  title,
  isDismissible,
  onDismiss,
  autoHide = false,
  delay = 5000,
}: OLToastProps) => {
  const [show, setShow] = useState(true)
  const handleDismiss = useCallback(() => {
    setShow(false)
    onDismiss?.()
  }, [onDismiss])

  useEffect(() => {
    if (!autoHide || !show) return
    const timeout = window.setTimeout(handleDismiss, delay)
    return () => window.clearTimeout(timeout)
  }, [autoHide, delay, handleDismiss, show])

  if (!show) return null

  return (
    <ShadcnNotification
      className={className}
      content={content}
      isDismissible={isDismissible}
      onDismiss={handleDismiss}
      title={title}
      type={type}
    />
  )
}
