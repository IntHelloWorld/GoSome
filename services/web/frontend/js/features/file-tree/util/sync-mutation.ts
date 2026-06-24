import { postJSON, deleteJSON } from '../../../infrastructure/fetch-json'
import { Folder } from '@ol-types/folder'
import { Doc } from '@ol-types/doc'
import type { ComposerHistoryOrigin } from '@/features/composer/types/history-origin'

export type FileTreeMutationOptions = {
  origin?: ComposerHistoryOrigin
}

export function syncRename(
  projectId: string,
  entityType: string,
  entityId: string,
  newName: string,
  options: FileTreeMutationOptions = {}
) {
  return postJSON(
    `/project/${projectId}/${getEntityPathName(entityType)}/${entityId}/rename`,
    {
      body: {
        name: newName,
        ...(options.origin ? { origin: options.origin } : {}),
      },
    }
  )
}

export function syncDelete(
  projectId: string,
  entityType: string,
  entityId: string,
  options: FileTreeMutationOptions = {}
) {
  return deleteJSON(
    `/project/${projectId}/${getEntityPathName(entityType)}/${entityId}`,
    options.origin ? { body: { origin: options.origin } } : undefined
  )
}

export function syncMove(
  projectId: string,
  entityType: string,
  entityId: string,
  toFolderId: string,
  options: FileTreeMutationOptions = {}
) {
  return postJSON(
    `/project/${projectId}/${getEntityPathName(entityType)}/${entityId}/move`,
    {
      body: {
        folder_id: toFolderId,
        ...(options.origin ? { origin: options.origin } : {}),
      },
    }
  )
}

export type NewDocEntity = {
  endpoint: 'doc'
  name: string
  docLines?: string[]
}

export type NewFolderEntity = {
  endpoint: 'folder'
  name: string
}

export type NewLinkedFileEntity = {
  endpoint: 'linked_file'
  name: string
  provider: string
  data: Record<string, any>
}

export type NewEntity = NewDocEntity | NewFolderEntity | NewLinkedFileEntity

type SyncCreateEntityReturn<T> = T extends NewDocEntity
  ? Promise<Doc>
  : T extends NewFolderEntity
    ? Promise<Folder>
    : T extends NewLinkedFileEntity
      ? Promise<{ new_file_id: string }>
      : never

export function syncCreateEntity<T extends NewEntity>(
  projectId: string,
  parentFolderId: string,
  newEntityData: T,
  options: FileTreeMutationOptions = {}
): SyncCreateEntityReturn<T> {
  const { endpoint, ...newEntity } = newEntityData
  return postJSON(`/project/${projectId}/${endpoint}`, {
    body: {
      parent_folder_id: parentFolderId,
      ...newEntity,
      ...(options.origin ? { origin: options.origin } : {}),
    },
  }) as SyncCreateEntityReturn<T>
}

function getEntityPathName(entityType: string) {
  return entityType === 'fileRef' ? 'file' : entityType
}

export function syncRootDocId(projectId: string, rootDocId: string) {
  return postJSON(`/project/${projectId}/settings`, {
    body: { rootDocId },
  })
}
