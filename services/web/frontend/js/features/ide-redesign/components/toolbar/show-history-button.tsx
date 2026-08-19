import { useTranslation } from 'react-i18next'
import IconButton from '@/shared/components/shadcn/icon-button'
import Tooltip from '@/shared/components/shadcn/tooltip'
import { useCallback } from 'react'
import { useEditorAnalytics } from '@/shared/hooks/use-editor-analytics'
import { useEditorWorkspaceContext } from '../../contexts/editor-workspace-context'

export default function ShowHistoryButton() {
  const { t } = useTranslation()
  const { activePrimaryTab, openTab, closeTab } = useEditorWorkspaceContext()
  const { sendEvent } = useEditorAnalytics()

  const toggleHistoryOpen = useCallback(() => {
    const historyOpen = activePrimaryTab?.kind === 'history'
    const action = historyOpen ? 'close' : 'open'
    sendEvent('navigation-clicked-history', { action })
    if (historyOpen) {
      closeTab('history')
    } else {
      openTab({ kind: 'history', title: t('history') })
    }
  }, [activePrimaryTab?.kind, closeTab, openTab, sendEvent, t])

  return (
    <div className="ide-redesign-toolbar-button-container">
      <Tooltip
        id="tooltip-open-history"
        description={t('history')}
        overlayProps={{ delay: 0, placement: 'bottom' }}
      >
        <IconButton
          icon="history"
          className="ide-redesign-toolbar-button-subdued ide-redesign-toolbar-button-icon"
          onClick={toggleHistoryOpen}
          accessibilityLabel={t('history')}
        />
      </Tooltip>
    </div>
  )
}
