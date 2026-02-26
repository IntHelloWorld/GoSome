import { useCallback } from 'react'
import { useRailContext } from '@/features/ide-redesign/contexts/rail-context'
import { useIsNewEditorEnabled } from '@/features/ide-redesign/utils/new-editor-utils'
import { useLayoutContext } from '@/shared/context/layout-context'

export default function useSchemaPanelLayout(): {
  showPanel: boolean
  showHeader: boolean
  mini: boolean
  openSchemaPanel: () => void
  closeSchemaPanel: () => void
} {
  const {
    selectedTab: selectedRailTab,
    isOpen: railIsOpen,
    openTab: openRailTab,
    setIsOpen: setRailIsOpen,
  } = useRailContext()
  const { schemaPanelOpen: schemaPanelOpenOldEditor, setSchemaPanelOpen } =
    useLayoutContext()

  const newEditor = useIsNewEditorEnabled()

  const schemaPanelOpen = newEditor
    ? selectedRailTab === 'schema-panel' && railIsOpen
    : schemaPanelOpenOldEditor

  const isReviewPanelOpen = newEditor
    ? selectedRailTab === 'review-panel' && railIsOpen
    : false

  const openSchemaPanel = useCallback(() => {
    if (newEditor) {
      openRailTab('schema-panel')
    } else {
      setSchemaPanelOpen(true)
    }
  }, [newEditor, setSchemaPanelOpen, openRailTab])

  const closeSchemaPanel = useCallback(() => {
    if (newEditor) {
      setRailIsOpen(false)
    } else {
      setSchemaPanelOpen(false)
    }
  }, [newEditor, setSchemaPanelOpen, setRailIsOpen])

  const showPanel = schemaPanelOpen
  const mini = !schemaPanelOpen && !isReviewPanelOpen
  const showHeader = showPanel && !mini

  return { showPanel, showHeader, mini, openSchemaPanel, closeSchemaPanel }
}
