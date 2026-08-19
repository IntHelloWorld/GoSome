import { useCallback } from 'react'
import { useEditorManagerContext } from '@/features/ide-react/context/editor-manager-context'
import { useFileTreePathContext } from '@/features/file-tree/contexts/file-tree-path'
import { getFigurePreviewPathCandidates } from '../utils/figure-preview'
import { useEditorWorkspaceContext } from '@/features/ide-redesign/contexts/editor-workspace-context'

export function useFigurePreviewOpener() {
  const { openFileWithId } = useEditorManagerContext()
  const { findEntityByPath } = useFileTreePathContext()
  const { openTab, openToSide } = useEditorWorkspaceContext()

  return useCallback(
    (path: string) => {
      for (const candidate of getFigurePreviewPathCandidates(path)) {
        const result = findEntityByPath(candidate)
        if (result?.type === 'fileRef') {
          openFileWithId(result.entity._id)
          const tabId = openTab(
            {
              kind: 'asset',
              fileId: result.entity._id,
              title: result.entity.name,
            },
            { group: 'secondary' }
          )
          openToSide(tabId)
          return true
        }
      }
      return false
    },
    [findEntityByPath, openFileWithId, openTab, openToSide]
  )
}
