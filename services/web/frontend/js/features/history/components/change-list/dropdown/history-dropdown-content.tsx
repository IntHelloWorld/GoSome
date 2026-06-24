import AddLabel from './menu-item/add-label'
import Download from './menu-item/download'
import { LoadedUpdate, Version } from '../../../services/types/update'
import { useCallback } from 'react'
import { ActiveDropdown } from '../../../hooks/use-dropdown-active-item'
import RestoreProject from './menu-item/restore-project'
import { usePermissionsContext } from '@/features/ide-react/context/permissions-context'
import { useHistoryContext } from '@/features/history/context/history-context'
import RollbackAgentTurn from './menu-item/rollback-agent-turn'

type VersionDropdownContentProps = {
  projectId: string
  version: Version
  update?: LoadedUpdate
  closeDropdownForItem: ActiveDropdown['closeDropdownForItem']
  endTimestamp: number
}

function HistoryDropdownContent({
  projectId,
  version,
  update,
  closeDropdownForItem,
  endTimestamp,
}: VersionDropdownContentProps) {
  const { updatesInfo } = useHistoryContext()
  const permissions = usePermissionsContext()
  const isCurrentVersion = version === updatesInfo.updates[0].toV
  const isAgentTurn = update?.meta.origin?.kind === 'agent-turn'
  const canRollbackAgentTurn = permissions.write && isAgentTurn && update
  const canRestoreVersion =
    permissions.write && !isCurrentVersion && !isAgentTurn

  const closeDropdown = useCallback(() => {
    closeDropdownForItem(version, 'moreOptions')
  }, [closeDropdownForItem, version])

  return (
    <>
      {permissions.labelVersion && (
        <AddLabel version={version} closeDropdown={closeDropdown} />
      )}
      <Download
        projectId={projectId}
        version={version}
        closeDropdown={closeDropdown}
      />
      {canRollbackAgentTurn ? (
        <RollbackAgentTurn
          projectId={projectId}
          update={update}
          closeDropdown={closeDropdown}
        />
      ) : null}
      {canRestoreVersion ? (
        <RestoreProject
          projectId={projectId}
          version={version}
          closeDropdown={closeDropdown}
          endTimestamp={endTimestamp}
        />
      ) : null}
    </>
  )
}

export default HistoryDropdownContent
