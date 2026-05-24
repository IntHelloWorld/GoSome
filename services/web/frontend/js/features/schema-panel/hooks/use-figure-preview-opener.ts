import { useCallback } from 'react'
import { useEditorManagerContext } from '@/features/ide-react/context/editor-manager-context'
import { useFileTreePathContext } from '@/features/file-tree/contexts/file-tree-path'
import { useRailContext } from '@/features/ide-redesign/contexts/rail-context'
import { openFigurePreviewByPath } from '../utils/figure-preview'

export function useFigurePreviewOpener() {
  const { openFileWithId } = useEditorManagerContext()
  const { findEntityByPath } = useFileTreePathContext()
  const { openTab: openRailTab } = useRailContext()

  return useCallback(
    (path: string) =>
      openFigurePreviewByPath(path, {
        findEntityByPath,
        openFileWithId,
        openRailTab,
      }),
    [findEntityByPath, openFileWithId, openRailTab]
  )
}
