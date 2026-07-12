import { useMemo } from 'react'
import { useProjectContext } from '@/shared/context/project-context'
import { useEditorOpenDocContext } from '@/features/ide-react/context/editor-open-doc-context'
import { useFileTreeData } from '@/shared/context/file-tree-data-context'
import { pathInFolder } from '@/features/file-tree/util/path'
import { useProjectBlocks } from '@/features/composer/context/project-blocks-context'
import type { AgentContext } from '../types/agent'
import type { Folder } from '../../../../../types/folder'

function collectFiles(folder: Folder, root: Folder) {
  const files: AgentContext['files'] = []

  const visit = (current: Folder) => {
    if (current._id !== root._id) {
      const path = pathInFolder(root, current._id)
      if (path) {
        files.push({ id: current._id, type: 'folder', path })
      }
    }

    current.docs.forEach(doc => {
      const path = pathInFolder(root, doc._id)
      if (path) {
        files.push({ id: doc._id, type: 'doc', path })
      }
    })

    current.fileRefs.forEach(file => {
      const path = pathInFolder(root, file._id)
      if (path) {
        files.push({ id: file._id, type: 'file', path })
      }
    })

    current.folders.forEach(visit)
  }

  visit(folder)
  return files
}

export function useAgentContext(): AgentContext {
  const { projectId } = useProjectContext()
  const { currentDocumentId, openDocName } = useEditorOpenDocContext()
  const { fileTreeData } = useFileTreeData()
  const { document } = useProjectBlocks()

  return useMemo(() => {
    const files = fileTreeData ? collectFiles(fileTreeData, fileTreeData) : []
    const composerOutline = Object.values(document.blocks).map(block => ({
      blockId: block.id,
      type: block.type,
      identity: block.identity,
      title: block.title ?? block.sectionTitle,
      summary: block.summary.text,
      imagePaths: 'imagePaths' in block ? block.imagePaths : undefined,
      syncStatus: 'syncStatus' in block ? block.syncStatus : undefined,
      docId: block.docId ?? block.sourceLinks[0]?.docId,
      path:
        (block.docId && document.sourceDocuments[block.docId]?.path) ||
        (block.sourceLinks[0]?.docId &&
          document.sourceDocuments[block.sourceLinks[0].docId]?.path) ||
        undefined,
      from: block.from ?? block.sourceLinks[0]?.from,
      to: block.to ?? block.sourceLinks[0]?.to,
      childIds: block.childIds,
      sourceLinks: block.sourceLinks.map(link => ({
        docId: link.docId,
        path: document.sourceDocuments[link.docId]?.path,
        from: link.from,
        to: link.to,
        sourceEntityId: link.sourceEntityId,
      })),
    }))

    return {
      projectId,
      currentDocId: currentDocumentId ?? undefined,
      currentDocName: openDocName ?? undefined,
      files,
      composerOutline,
    }
  }, [currentDocumentId, document, fileTreeData, openDocName, projectId])
}
