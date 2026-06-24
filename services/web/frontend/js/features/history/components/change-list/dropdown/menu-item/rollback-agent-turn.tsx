import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import OLDropdownMenuItem from '@/shared/components/ol/ol-dropdown-menu-item'
import MaterialIcon from '@/shared/components/material-icon'
import { useRollbackAgentTurn } from '@/features/history/context/hooks/use-rollback-agent-turn'
import type { LoadedUpdate } from '@/features/history/services/types/update'
import { RestoreProjectModal } from '@/features/history/components/diff-view/modals/restore-project-modal'

type RollbackAgentTurnProps = {
  projectId: string
  update: LoadedUpdate
  closeDropdown: () => void
}

function RollbackAgentTurn({
  projectId,
  update,
  closeDropdown,
}: RollbackAgentTurnProps) {
  const { t } = useTranslation()
  const { rollbackAgentTurn, isRollingBack, rollbackError } =
    useRollbackAgentTurn()
  const [showModal, setShowModal] = useState(false)

  const handleClick = useCallback(() => {
    closeDropdown()
    setShowModal(true)
  }, [closeDropdown])

  const handleRollback = useCallback(() => {
    void rollbackAgentTurn(projectId, update)
  }, [projectId, rollbackAgentTurn, update])

  if (update.meta.origin?.kind !== 'agent-turn') {
    return null
  }

  return (
    <>
      <OLDropdownMenuItem
        as="button"
        leadingIcon={<MaterialIcon type="undo" />}
        onClick={handleClick}
        disabled={isRollingBack}
      >
        {t('history_agent_rollback_to_this_version')}
      </OLDropdownMenuItem>
      <RestoreProjectModal
        setShow={setShowModal}
        show={showModal}
        endTimestamp={update.meta.start_ts}
        isRestoring={isRollingBack}
        onRestore={handleRollback}
        errorContent={rollbackError?.message}
        variant="rollback-agent-turn"
      />
    </>
  )
}

export default RollbackAgentTurn
