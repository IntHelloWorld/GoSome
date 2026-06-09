import { syncCreateEntity } from '@/features/file-tree/util/sync-mutation'
import {
  isBlockedFilename,
  isCleanFilename,
} from '@/features/file-tree/util/safe-path'
import type { Folder } from '@ol-types/folder'
import type { AgentOperation, AgentToolCall } from '../../types/agent'
import type { CreateDocContext } from './types'
import { normalizePath } from './source-utils'

function getPathParts(path: string) {
  const normalizedPath = normalizePath(path).trim()
  const parts = normalizedPath.split('/').filter(Boolean)
  if (parts.length === 0) {
    throw new Error('createDoc requires a file path.')
  }
  return {
    path: parts.join('/'),
    parentParts: parts.slice(0, -1),
    name: parts[parts.length - 1],
  }
}

function assertCleanFolderName(name: string) {
  if (!isCleanFilename(name)) {
    throw new Error(`createDoc requires a valid folder name: ${name}`)
  }
}

function assertNameAvailableInFolder(folder: Folder, name: string, path: string) {
  const existing =
    folder.docs.find(entity => entity.name === name) ||
    folder.fileRefs.find(entity => entity.name === name) ||
    folder.folders.find(entity => entity.name === name)

  if (existing) {
    throw new Error(`createDoc target already exists: ${path}`)
  }
}

async function resolveOrCreateParentFolder(
  projectId: string,
  rootFolder: Folder,
  parentParts: string[],
  context: CreateDocContext
) {
  let parent = rootFolder
  const createdFolders: string[] = []
  const pathParts: string[] = []

  for (const name of parentParts) {
    assertCleanFolderName(name)
    pathParts.push(name)
    const path = pathParts.join('/')

    const existingFolder = parent.folders.find(folder => folder.name === name)
    if (existingFolder) {
      parent = existingFolder
      continue
    }

    const createdFolder = context.getCreatedFolder(path)
    if (createdFolder) {
      parent = createdFolder
      continue
    }

    const blockingEntity =
      parent.docs.find(entity => entity.name === name) ||
      parent.fileRefs.find(entity => entity.name === name)

    if (blockingEntity) {
      throw new Error(
        `createDoc path segment is not a folder: ${pathParts.join('/')}`
      )
    }

    parent = await syncCreateEntity(projectId, parent._id, {
      endpoint: 'folder',
      name,
    })
    context.registerCreatedFolder(path, parent)
    createdFolders.push(path)
  }

  return { parent, createdFolders }
}

export async function createDocTool(
  toolCall: AgentToolCall,
  context: CreateDocContext
) {
  const { projectId, fileTreeData, createOperationId } = context
  const path = typeof toolCall.input.path === 'string' ? toolCall.input.path : ''
  const content =
    typeof toolCall.input.content === 'string' ? toolCall.input.content : ''
  const resolvedPath = getPathParts(path)

  if (!isCleanFilename(resolvedPath.name)) {
    throw new Error('createDoc requires a valid file name.')
  }

  if (context.getCreatedDocId(resolvedPath.path)) {
    throw new Error(`createDoc target already exists: ${resolvedPath.path}`)
  }

  const { parent, createdFolders } = await resolveOrCreateParentFolder(
    projectId,
    fileTreeData,
    resolvedPath.parentParts,
    context
  )
  assertNameAvailableInFolder(parent, resolvedPath.name, resolvedPath.path)

  if (
    parent._id === fileTreeData._id &&
    isBlockedFilename(resolvedPath.name)
  ) {
    throw new Error('createDoc cannot create a blocked root-level file name.')
  }

  const doc = await syncCreateEntity(projectId, parent._id, {
    endpoint: 'doc',
    name: resolvedPath.name,
    docLines: content ? content.split('\n') : [],
  })
  context.registerCreatedDoc(resolvedPath.path, doc._id)

  const operation: AgentOperation = {
    id: toolCall.id || createOperationId(),
    type: 'create-doc',
    docId: doc._id,
    path: resolvedPath.path,
    content,
    createdFolders,
    resources: [
      { kind: 'file-tree', access: 'write' },
      { kind: 'doc', id: doc._id, access: 'write' },
    ],
    reviewDecision: 'approved',
    status: 'applied',
    diffTarget: {
      type: 'latex',
      absolutePath: `/${resolvedPath.path}`,
    },
    diffLines: content.split('\n').map(line => ({
      kind: 'added',
      content: line,
    })),
  }

  return {
    status: 'applied',
    docId: doc._id,
    path: resolvedPath.path,
    createdFolders,
    operation,
  }
}
