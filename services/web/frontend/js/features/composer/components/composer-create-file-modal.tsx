import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { syncCreateEntity } from '@/features/file-tree/util/sync-mutation'
import {
  isBlockedFilename,
  isCleanFilename,
} from '@/features/file-tree/util/safe-path'
import { useProjectContext } from '@/shared/context/project-context'
import { useFileTreeData } from '@/shared/context/file-tree-data-context'
import {
  OLModal,
  OLModalBody,
  OLModalFooter,
  OLModalHeader,
  OLModalTitle,
} from '@/shared/components/ol/ol-modal'
import OLButton from '@/shared/components/ol/ol-button'
import OLFormGroup from '@/shared/components/ol/ol-form-group'
import OLFormLabel from '@/shared/components/ol/ol-form-label'
import OLFormControl from '@/shared/components/ol/ol-form-control'
import OLNotification from '@/shared/components/ol/ol-notification'
import type { Folder } from '@ol-types/folder'

type ComposerCreateFileModalProps = {
  onCancel: () => void
  onCreated: (docId: string, path: string) => void
}

function findRootEntityByName(rootFolder: Folder, name: string) {
  return (
    rootFolder.docs.find(entity => entity.name === name) ||
    rootFolder.fileRefs.find(entity => entity.name === name) ||
    rootFolder.folders.find(entity => entity.name === name)
  )
}

function getBaseFileName(input: string) {
  return input.trim().replace(/\.tex$/i, '')
}

export function ComposerCreateFileModal({
  onCancel,
  onCreated,
}: ComposerCreateFileModalProps) {
  const { t } = useTranslation()
  const { projectId } = useProjectContext()
  const { fileTreeData } = useFileTreeData()
  const [fileName, setFileName] = useState('')
  const [isCreating, setIsCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const baseFileName = getBaseFileName(fileName)
  const texFileName = baseFileName ? `${baseFileName}.tex` : ''

  const validationError = useMemo(() => {
    if (!baseFileName) {
      return t('composer_create_file_name_required')
    }

    if (!isCleanFilename(texFileName)) {
      return t('composer_create_file_invalid_name')
    }

    if (isBlockedFilename(texFileName)) {
      return t('composer_create_file_blocked_name')
    }

    if (findRootEntityByName(fileTreeData, texFileName)) {
      return t('composer_create_file_duplicate_name')
    }

    return null
  }, [baseFileName, fileTreeData, t, texFileName])

  const handleCreate = async () => {
    if (validationError || isCreating) {
      return
    }

    setIsCreating(true)
    setError(null)
    try {
      const doc = await syncCreateEntity(projectId, fileTreeData._id, {
        endpoint: 'doc',
        name: texFileName,
        docLines: [],
      })
      onCreated(doc._id, texFileName)
    } catch (createError) {
      console.error('[ComposerCreateFileModal] Failed to create file:', createError)
      setError(t('generic_something_went_wrong'))
      setIsCreating(false)
    }
  }

  return (
    <OLModal show onHide={onCancel} returnFocusOnDeactivate={false}>
      <OLModalHeader>
        <OLModalTitle>{t('composer_create_file')}</OLModalTitle>
      </OLModalHeader>
      <OLModalBody>
        <OLFormGroup controlId="composer-create-file-name">
          <OLFormLabel>{t('file_name')}</OLFormLabel>
          <OLFormControl
            value={fileName}
            onChange={event => {
              setFileName(event.target.value)
              setError(null)
            }}
            onKeyDown={event => {
              if (event.key === 'Enter') {
                event.preventDefault()
                void handleCreate()
              }
            }}
            autoFocus
            disabled={isCreating}
            placeholder="new-section"
            append=".tex"
          />
        </OLFormGroup>
        {baseFileName && validationError && (
          <OLNotification type="error" content={validationError} />
        )}
        {error && <OLNotification type="error" content={error} />}
      </OLModalBody>
      <OLModalFooter>
        <OLButton variant="secondary" onClick={onCancel} disabled={isCreating}>
          {t('cancel')}
        </OLButton>
        <OLButton
          variant="primary"
          disabled={Boolean(validationError)}
          isLoading={isCreating}
          loadingLabel={t('create')}
          onClick={() => void handleCreate()}
        >
          {t('create')}
        </OLButton>
      </OLModalFooter>
    </OLModal>
  )
}
