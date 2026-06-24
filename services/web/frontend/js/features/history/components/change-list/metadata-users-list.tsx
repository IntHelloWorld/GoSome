import { useTranslation } from 'react-i18next'
import { LoadedUpdate } from '../../services/types/update'
import UserNameWithColoredBadge from './user-name-with-colored-badge'
import { getBackgroundColorForUserId } from '@/shared/utils/colors'

type MetadataUsersListProps = {
  currentUserId: string
} & Pick<LoadedUpdate['meta'], 'users' | 'origin'>

function MetadataUsersList({
  users,
  origin,
  currentUserId,
}: MetadataUsersListProps) {
  const { t } = useTranslation()
  let emptyUsersLabel = t('anonymous')
  if (
    origin?.kind === 'history-resync' ||
    origin?.kind === 'history-migration'
  ) {
    emptyUsersLabel = t('overleaf_history_system')
  }
  if (origin?.kind === 'agent-turn' || origin?.kind === 'agent-rollback') {
    emptyUsersLabel = t('history_agent')
  }

  return (
    <ol
      className="history-version-metadata-users"
      data-testid="history-version-metadata-users"
    >
      {users.map((user, index) => (
        <li key={index}>
          <UserNameWithColoredBadge user={user} currentUserId={currentUserId} />
        </li>
      ))}
      {!users.length && (
        <li>
          <span
            className="history-version-user-badge-color"
            style={{ backgroundColor: getBackgroundColorForUserId() }}
          />
          {emptyUsersLabel}
        </li>
      )}
    </ol>
  )
}

export default MetadataUsersList
