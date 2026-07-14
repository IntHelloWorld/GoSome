import { useTranslation } from 'react-i18next'
import { LoadedUpdate } from '../../services/types/update'
import {
  getProjectOpDoc,
  getSummaryChangeCount,
} from '../../utils/history-details'

type AgentChangeProps = {
  update: LoadedUpdate
}

function AgentChange({ update }: AgentChangeProps) {
  const { t } = useTranslation()
  const summaryChangeCount = getSummaryChangeCount(update.summary_ops)
  const isRollback = update.meta.origin?.kind === 'agent-rollback'

  if (isRollback) {
    return (
      <ol className="history-version-changes">
        <li>
          <div
            className="history-version-change-action"
            data-testid="history-version-change-action"
          >
            {t('history_agent_rollback')}
          </div>
        </li>
      </ol>
    )
  }

  return (
    <ol className="history-version-changes">
      <li>
        <div
          className="history-version-change-action"
          data-testid="history-version-change-action"
        >
          {t('history_agent_edited_project')}
        </div>
      </li>
      {update.pathnames.map(pathname => (
        <li key={pathname}>
          <div
            className="history-version-change-action"
            data-testid="history-version-change-action"
          >
            {t('file_action_edited')}
          </div>
          <div
            className="history-version-change-doc"
            data-testid="history-version-change-doc"
            translate="no"
          >
            {pathname}
          </div>
        </li>
      ))}
      {update.project_ops.map((op, index) => (
        <li key={index}>
          <div
            className="history-version-change-action"
            data-testid="history-version-change-action"
          >
            {op.rename && t('file_action_renamed')}
            {op.add && t('file_action_created')}
            {op.remove && t('file_action_deleted')}
          </div>
          <div
            className="history-version-change-doc"
            data-testid="history-version-change-doc"
            translate="no"
          >
            {getProjectOpDoc(op)}
          </div>
        </li>
      ))}
      {summaryChangeCount > 0 ? (
        <li>
          <div
            className="history-version-change-action"
            data-testid="history-version-change-action"
          >
            {t('history_summary_updates', {
              count: summaryChangeCount,
            })}
          </div>
        </li>
      ) : null}
    </ol>
  )
}

export default AgentChange
