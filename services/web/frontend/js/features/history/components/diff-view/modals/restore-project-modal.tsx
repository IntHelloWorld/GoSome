import {
  OLModal,
  OLModalBody,
  OLModalFooter,
  OLModalHeader,
  OLModalTitle,
} from '@/shared/components/ol/ol-modal'
import { formatDate } from '@/utils/dates'
import { useCallback } from 'react'
import OLButton from '@/shared/components/ol/ol-button'
import { useTranslation } from 'react-i18next'
import OLNotification from '@/shared/components/ol/ol-notification'

type RestoreProjectModalProps = {
  setShow: React.Dispatch<React.SetStateAction<boolean>>
  show: boolean
  isRestoring: boolean
  endTimestamp: number
  onRestore: () => void
  errorContent?: string
  variant: 'restore-project' | 'rollback-agent-turn'
}

export const RestoreProjectModal = ({
  setShow,
  show,
  endTimestamp,
  isRestoring,
  onRestore,
  errorContent,
  variant,
}: RestoreProjectModalProps) => {
  const { t } = useTranslation()
  const formattedTimestamp = formatDate(endTimestamp)
  const isAgentRollback = variant === 'rollback-agent-turn'
  const title = isAgentRollback
    ? t('history_agent_rollback_modal_title')
    : t('restore_this_version')
  const description = isAgentRollback
    ? t('history_agent_rollback_modal_description', {
        timestamp: formattedTimestamp,
      })
    : t('your_current_project_will_revert_to_the_version_from_time', {
        timestamp: formattedTimestamp,
      })
  const loadingLabel = isAgentRollback
    ? t('history_agent_rollback_modal_loading')
    : t('restoring')
  const confirmLabel = isAgentRollback
    ? t('history_agent_rollback_modal_confirm')
    : t('restore')

  const onCancel = useCallback(() => {
    setShow(false)
  }, [setShow])

  return (
    <OLModal onHide={() => setShow(false)} show={show}>
      <OLModalHeader>
        <OLModalTitle>{title}</OLModalTitle>
      </OLModalHeader>
      <OLModalBody>
        <p>{description}</p>
        {errorContent ? (
          <OLNotification
            type="error"
            content={errorContent}
            className="row-spaced-small"
          />
        ) : null}
      </OLModalBody>
      <OLModalFooter>
        <OLButton variant="secondary" onClick={onCancel} disabled={isRestoring}>
          {t('cancel')}
        </OLButton>
        <OLButton
          variant="primary"
          onClick={onRestore}
          disabled={isRestoring}
          isLoading={isRestoring}
          loadingLabel={loadingLabel}
        >
          {confirmLabel}
        </OLButton>
      </OLModalFooter>
    </OLModal>
  )
}
