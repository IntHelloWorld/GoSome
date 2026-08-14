import { FormEvent, useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Tag } from '../../../../../../app/src/Features/Tags/types'
import useAsync from '../../../../shared/hooks/use-async'
import { useProjectListContext } from '../../context/project-list-context'
import { useRefWithAutoFocus } from '../../../../shared/hooks/use-ref-with-auto-focus'
import useSelectColor from '../../hooks/use-select-color'
import { editTag } from '../../util/api'
import { getTagColor, MAX_TAG_LENGTH } from '../../util/tag'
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

type EditTagModalProps = {
  id: string
  tag?: Tag
  onEdit: (tagId: string, newTagName: string, newTagColor?: string) => void
  onClose: () => void
}

export function EditTagModal({ id, tag, onEdit, onClose }: EditTagModalProps) {
  const { tags } = useProjectListContext()
  const { t } = useTranslation()
  const { isLoading, isError, reset, runAsync, status } = useAsync()
  const { autoFocusedRef } = useRefWithAutoFocus<HTMLInputElement>()

  const [newTagName, setNewTagName] = useState<string | undefined>()
  const [validationError, setValidationError] = useState<string>()

  const { selectedColor } = useSelectColor(getTagColor(tag))

  useEffect(() => {
    setNewTagName(tag?.name)
    if (!tag) {
      setValidationError(undefined)
      reset()
    }
  }, [reset, tag])

  const runEditTag = useCallback(
    (tagId: string) => {
      if (newTagName) {
        const color = selectedColor
        runAsync(editTag(tagId, newTagName, color))
          .then(() => onEdit(tagId, newTagName, color))
          .catch(debugConsole.error)
      }
    },
    [runAsync, newTagName, selectedColor, onEdit]
  )

  const handleSubmit = useCallback(
    (e: FormEvent) => {
      e.preventDefault()
      if (tag) {
        runEditTag(tag._id)
      }
    },
    [tag, runEditTag]
  )

  useEffect(() => {
    if (newTagName && newTagName.length > MAX_TAG_LENGTH) {
      setValidationError(
        t('tag_name_cannot_exceed_characters', { maxLength: MAX_TAG_LENGTH })
      )
    } else if (
      newTagName &&
      newTagName !== tag?.name &&
      tags.find(tag => tag.name === newTagName)
    ) {
      setValidationError(t('tag_name_is_already_used', { tagName: newTagName }))
    } else if (validationError) {
      setValidationError(undefined)
    }
  }, [newTagName, tags, tag?.name, t, validationError])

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
          <FormGroup controlId="edit-tag-modal">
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
            <div>
              <ColorPicker selectRandomColorWhenEmpty={false} />
            </div>
          </FormGroup>
        </form>
        {validationError && (
          <Notification className="tw:mt-4" content={validationError} type="error" />
        )}
        {isError && (
          <Notification
            className="tw:mt-4"
            content={t('generic_something_went_wrong')}
            type="error"
          />
        )}
      </ShadcnModalBody>

      <ShadcnModalFooter>
        <Button variant="secondary" onClick={onClose} disabled={isLoading}>
          {t('cancel')}
        </Button>
        <Button
          onClick={() => runEditTag(tag._id)}
          variant="primary"
          disabled={
            isLoading ||
            status === 'pending' ||
            !newTagName?.length ||
            (newTagName === tag?.name && selectedColor === getTagColor(tag)) ||
            !!validationError
          }
          isLoading={isLoading}
          loadingLabel={t('saving')}
        >
          {t('save')}
        </Button>
      </ShadcnModalFooter>
    </ShadcnModal>
  )
}
