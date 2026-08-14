import { FormEvent, useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import useAsync from '../../../../shared/hooks/use-async'
import { useRefWithAutoFocus } from '../../../../shared/hooks/use-ref-with-auto-focus'
import useSelectColor from '../../hooks/use-select-color'
import { deleteTag, editTag } from '../../util/api'
import { Tag } from '../../../../../../app/src/Features/Tags/types'
import { getTagColor } from '../../util/tag'
import { ColorPicker } from '../color-picker/color-picker'
import { debugConsole } from '@/utils/debugging'
import {
  ShadcnModal,
  ShadcnModalBody,
  ShadcnModalFooter,
  ShadcnModalHeader,
  ShadcnModalTitle,
} from '@/shared/components/shadcn/modal'
import FormGroup from '@/shared/components/shadcn/form-group'
import FormLabel from '@/shared/components/shadcn/form-label'
import Button from '@/shared/components/shadcn/button'
import Notification from '@/shared/components/shadcn/notification'
import FormControl from '@/shared/components/shadcn/form-control'

type ManageTagModalProps = {
  id: string
  tag?: Tag
  onEdit: (tagId: string, newTagName: string, newTagColor?: string) => void
  onDelete: (tagId: string) => void
  onClose: () => void
}

export function ManageTagModal({
  id,
  tag,
  onEdit,
  onDelete,
  onClose,
}: ManageTagModalProps) {
  const { t } = useTranslation()
  const { autoFocusedRef } = useRefWithAutoFocus<HTMLInputElement>()
  const {
    isLoading: isDeleteLoading,
    isError: isDeleteError,
    reset: resetDelete,
    runAsync: runDeleteAsync,
  } = useAsync()
  const {
    isLoading: isUpdateLoading,
    isError: isRenameError,
    reset: resetEdit,
    runAsync: runEditAsync,
  } = useAsync()
  const [newTagName, setNewTagName] = useState<string | undefined>(tag?.name)
  const { selectedColor } = useSelectColor(tag?.color)

  useEffect(() => {
    setNewTagName(tag?.name)
    if (!tag) {
      resetDelete()
      resetEdit()
    }
  }, [resetDelete, resetEdit, tag])

  const runDeleteTag = useCallback(
    (tagId: string) => {
      runDeleteAsync(deleteTag(tagId))
        .then(() => {
          onDelete(tagId)
        })
        .catch(debugConsole.error)
    },
    [runDeleteAsync, onDelete]
  )

  const runUpdateTag = useCallback(
    (tagId: string) => {
      if (newTagName) {
        runEditAsync(editTag(tagId, newTagName, selectedColor))
          .then(() => onEdit(tagId, newTagName, selectedColor))
          .catch(debugConsole.error)
      }
    },
    [runEditAsync, newTagName, selectedColor, onEdit]
  )

  const handleSubmit = useCallback(
    (e: FormEvent) => {
      e.preventDefault()
      if (tag) {
        runUpdateTag(tag._id)
      }
    },
    [tag, runUpdateTag]
  )

  if (!tag) {
    return null
  }

  return (
    <ShadcnModal show onHide={onClose} id={id} closeOnInteractOutside={false}>
      <ShadcnModalHeader>
        <ShadcnModalTitle>{t('edit_tag')}</ShadcnModalTitle>
      </ShadcnModalHeader>

      <ShadcnModalBody>
        <form onSubmit={handleSubmit}>
          <FormGroup controlId="manage-tag-modal">
            <FormLabel>{t('edit_tag_name')}</FormLabel>
            <FormControl
              ref={autoFocusedRef}
              type="text"
              name="new-tag-name"
              value={newTagName === undefined ? (tag.name ?? '') : newTagName}
              required
              onChange={e => setNewTagName(e.target.value)}
            />
          </FormGroup>
          <FormGroup aria-hidden="true" className="tw:mb-0">
            <FormLabel>{t('tag_color')}</FormLabel>
            <ColorPicker
              disableCustomColor
              selectRandomColorWhenEmpty={false}
            />
          </FormGroup>
        </form>
        {(isDeleteError || isRenameError) && (
          <Notification
            className="tw:mt-4"
            type="error"
            content={t('generic_something_went_wrong')}
          />
        )}
      </ShadcnModalBody>

      <ShadcnModalFooter>
        <Button
          variant="danger"
          onClick={() => runDeleteTag(tag._id)}
          className="tw:mr-auto"
          disabled={isDeleteLoading || isUpdateLoading}
          isLoading={isDeleteLoading}
          loadingLabel={t('deleting')}
        >
          {t('delete_tag')}
        </Button>
        <Button
          variant="secondary"
          onClick={onClose}
          disabled={isDeleteLoading || isUpdateLoading}
        >
          {t('save_or_cancel-cancel')}
        </Button>
        <Button
          variant="primary"
          onClick={() => runUpdateTag(tag._id)}
          disabled={Boolean(
            isUpdateLoading ||
            isDeleteLoading ||
            !newTagName?.length ||
            (newTagName === tag?.name && selectedColor === getTagColor(tag))
          )}
          isLoading={isUpdateLoading}
          loadingLabel={t('saving')}
        >
          {t('save_or_cancel-save')}
        </Button>
      </ShadcnModalFooter>
    </ShadcnModal>
  )
}
