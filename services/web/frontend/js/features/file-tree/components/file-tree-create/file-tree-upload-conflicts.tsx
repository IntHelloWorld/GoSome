import { FileTreeEntity } from '../../../../../../types/file-tree-entity'
import { useTranslation } from 'react-i18next'
import { useProjectContext } from '@/shared/context/project-context'
import { useCallback } from 'react'
import { syncDelete } from '@/features/file-tree/util/sync-mutation'
import { TFunction } from 'i18next'
import OLButton from '@/shared/components/ol/ol-button'

export type Conflict = {
  entity: FileTreeEntity
  type: 'file' | 'folder'
}

const getConflictText = (conflicts: Conflict[], t: TFunction) => {
  const hasFolderConflict = conflicts.some(
    conflict => conflict.type === 'folder'
  )

  const hasFileConflict = conflicts.some(conflict => conflict.type === 'file')

  if (hasFolderConflict && hasFileConflict) {
    return t('the_following_files_and_folders_already_exist_in_this_project')
  }

  if (hasFolderConflict) {
    return t('the_following_folder_already_exists_in_this_project', {
      count: conflicts.length,
    })
  }

  return t('the_following_files_already_exist_in_this_project')
}

export function FileUploadConflicts({
  cancel,
  conflicts,
  handleOverwrite,
}: {
  cancel: () => void
  conflicts: Conflict[]
  handleOverwrite: () => void
}) {
  const { t } = useTranslation()

  // Don't allow overwriting folders with files
  const hasFolderConflict = conflicts.some(
    conflict => conflict.type === 'folder'
  )

  return (
    <div className="modal-new-file-body-conflict tw:text-sm">
      {conflicts.length > 0 && (
        <>
          <p className="tw:mb-0 tw:text-center">
            {getConflictText(conflicts, t)}
          </p>

          <ul className="tw:mt-3 tw:list-none tw:p-0 tw:text-center">
            {conflicts.map((conflict, index) => (
              <li key={index}>
                <strong>{conflict.entity.name}</strong>
              </li>
            ))}
          </ul>
        </>
      )}

      {!hasFolderConflict && (
        <p className="tw:mt-3 tw:text-center">
          {t('do_you_want_to_overwrite_them')}
        </p>
      )}

      <div className="tw:flex tw:justify-center tw:gap-2">
        <OLButton variant="secondary" onClick={cancel}>
          {t('cancel')}
        </OLButton>
        {!hasFolderConflict && (
          <OLButton variant="danger" onClick={handleOverwrite}>
            {t('overwrite')}
          </OLButton>
        )}
      </div>
    </div>
  )
}

export function FolderUploadConflicts({
  cancel,
  handleOverwrite,
  conflicts,
  setError,
}: {
  cancel: () => void
  handleOverwrite: () => void
  conflicts: Conflict[]
  setError: (error: string) => void
}) {
  const { t } = useTranslation()
  const { projectId } = useProjectContext()

  // Don't allow overwriting files with a folder
  const hasFileConflict = conflicts.some(conflict => conflict.type === 'file')

  const deleteAndRetry = useCallback(async () => {
    // TODO: confirm deletion?

    try {
      await Promise.all(
        conflicts.map(conflict =>
          syncDelete(projectId, 'folder', conflict.entity._id)
        )
      )

      handleOverwrite()
    } catch (error: any) {
      setError(error.message)
    }
  }, [setError, conflicts, handleOverwrite, projectId])

  return (
    <div className="modal-new-file-body-conflict tw:text-sm">
      <p className="tw:mb-0 tw:text-center">{getConflictText(conflicts, t)}</p>

      <ul className="tw:mt-3 tw:list-none tw:p-0 tw:text-center">
        {conflicts.map((conflict, index) => (
          <li key={index}>
            <strong>{conflict.entity.name}</strong>
          </li>
        ))}
      </ul>

      {!hasFileConflict && (
        <p className="tw:mt-3 tw:text-center">
          {t('overwriting_the_original_folder')}
          <br />
          {t('do_you_want_to_overwrite_it', {
            count: conflicts.length,
          })}
        </p>
      )}

      <div className="tw:flex tw:justify-center tw:gap-2">
        <OLButton variant="secondary" onClick={cancel}>
          {t('cancel')}
        </OLButton>
        {!hasFileConflict && (
          <OLButton variant="danger" onClick={deleteAndRetry}>
            {t('overwrite')}
          </OLButton>
        )}
      </div>
    </div>
  )
}
