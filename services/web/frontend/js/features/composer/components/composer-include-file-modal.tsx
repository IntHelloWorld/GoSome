import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  OLModal,
  OLModalBody,
  OLModalFooter,
  OLModalHeader,
  OLModalTitle,
} from '@/shared/components/ol/ol-modal'
import OLButton from '@/shared/components/ol/ol-button'
import OLFormGroup from '@/shared/components/ol/ol-form-group'
import { Select } from '@/shared/components/select'
import {
  filterDocs,
  type File,
} from '@/features/source-editor/utils/file'
import { useCurrentProjectFolders } from '@/features/source-editor/hooks/use-current-project-folders'

type ComposerIncludeFileModalProps = {
  excludedDocIds?: string[]
  onCancel: () => void
  onInsert: (path: string) => void
}

function isTexDoc(file: File) {
  return file.name.toLowerCase().endsWith('.tex')
}

export function ComposerIncludeFileModal({
  excludedDocIds = [],
  onCancel,
  onInsert,
}: ComposerIncludeFileModalProps) {
  const { t } = useTranslation()
  const { rootFolder } = useCurrentProjectFolders()
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const excludedDocIdSet = useMemo(
    () => new Set(excludedDocIds),
    [excludedDocIds]
  )
  const texFiles = useMemo(
    () =>
      (filterDocs(rootFolder) ?? []).filter(
        file => isTexDoc(file) && !excludedDocIdSet.has(file.id)
      ),
    [excludedDocIdSet, rootFolder]
  )
  const noFiles = texFiles.length === 0

  return (
    <OLModal
      onHide={onCancel}
      className="figure-modal"
      show
      returnFocusOnDeactivate={false}
    >
      <OLModalHeader>
        <OLModalTitle>{t('composer_insert_include_file')}</OLModalTitle>
      </OLModalHeader>
      <OLModalBody>
        <OLFormGroup>
          <Select
            items={texFiles}
            itemToString={file => (file ? file.name : '')}
            itemToSubtitle={file => file?.path ?? ''}
            itemToKey={file => file.id}
            defaultText={
              noFiles
                ? t('composer_no_tex_files_found')
                : t('composer_select_tex_file_from_project_files')
            }
            label={t('composer_tex_file')}
            onSelectedItemChanged={file => setSelectedFile(file ?? null)}
          />
        </OLFormGroup>
      </OLModalBody>
      <OLModalFooter>
        <OLButton variant="secondary" onClick={onCancel}>
          {t('cancel')}
        </OLButton>
        <OLButton
          variant="primary"
          disabled={!selectedFile}
          onClick={() => {
            if (selectedFile) {
              onInsert(`${selectedFile.path}${selectedFile.name}`)
            }
          }}
        >
          {t('insert')}
        </OLButton>
      </OLModalFooter>
    </OLModal>
  )
}
