import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Tag } from '../../../../../../app/src/Features/Tags/types'
import useAsync from '../../../../shared/hooks/use-async'
import { useProjectListContext } from '../../context/project-list-context'
import { useRefWithAutoFocus } from '../../../../shared/hooks/use-ref-with-auto-focus'
import useSelectColor from '../../hooks/use-select-color'
import { createTag } from '../../util/api'
import { MAX_TAG_LENGTH } from '../../util/tag'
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
import FormControl from '@/shared/components/shadcn/form-control'
import Notification from '@/shared/components/shadcn/notification'

type CreateTagModalProps = {
  id: string
  show: boolean
  onCreate: (tag: Tag) => void
  onClose: () => void
  disableCustomColor?: boolean
}

export default function CreateTagModal({
  id,
  show,
  onCreate,
  onClose,
  disableCustomColor,
}: CreateTagModalProps) {
  const { tags } = useProjectListContext()
  const { selectedColor, selectColor } = useSelectColor()
  const { t } = useTranslation()
  const { isLoading, isError, reset, runAsync, status } = useAsync<Tag>()
  const { autoFocusedRef } = useRefWithAutoFocus<HTMLInputElement>()

  const [tagName, setTagName] = useState<string>()
  const [validationError, setValidationError] = useState<string>()

  useEffect(() => {
    if (!show) {
      setTagName(undefined)
      setValidationError(undefined)
      selectColor(undefined)
      reset()
    }
  }, [reset, selectColor, show])

  const runCreateTag = useCallback(() => {
    if (tagName) {
      runAsync(createTag(tagName, selectedColor))
        .then(tag => onCreate(tag))
        .catch(debugConsole.error)
    }
  }, [runAsync, tagName, selectedColor, onCreate])

  const handleSubmit = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault()
      runCreateTag()
    },
    [runCreateTag]
  )

  useEffect(() => {
    if (tagName && tagName.length > MAX_TAG_LENGTH) {
      setValidationError(
        t('tag_name_cannot_exceed_characters', { maxLength: MAX_TAG_LENGTH })
      )
    } else if (tagName && tags.find(tag => tag.name === tagName)) {
      setValidationError(t('tag_name_is_already_used', { tagName }))
    } else if (validationError) {
      setValidationError(undefined)
    }
  }, [tagName, tags, t, validationError])

  if (!show) {
    return null
  }

  return (
    <ShadcnModal
      show
      onHide={onClose}
      id={id}
      closeOnInteractOutside={false}
    >
      <ShadcnModalHeader>
        <ShadcnModalTitle>{t('create_new_tag')}</ShadcnModalTitle>
      </ShadcnModalHeader>

      <ShadcnModalBody>
        <form onSubmit={handleSubmit}>
          <FormGroup controlId="create-tag-modal-form">
            <FormLabel>{t('new_tag_name')}</FormLabel>
            <FormControl
              name="new-tag-form-name"
              onChange={e => setTagName(e.target.value)}
              ref={autoFocusedRef}
              required
              type="text"
            />
          </FormGroup>
          <FormGroup aria-hidden="true" className="tw:mb-0">
            <FormLabel>{t('tag_color')}</FormLabel>
            <div>
              <ColorPicker disableCustomColor={disableCustomColor} />
            </div>
          </FormGroup>
        </form>
        {validationError && (
          <Notification
            className="tw:mt-4"
            type="error"
            content={validationError}
          />
        )}
        {isError && (
          <Notification
            className="tw:mt-4"
            type="error"
            content={t('generic_something_went_wrong')}
          />
        )}
      </ShadcnModalBody>

      <ShadcnModalFooter>
        <Button
          variant="secondary"
          onClick={onClose}
          disabled={status === 'pending'}
        >
          {t('cancel')}
        </Button>
        <Button
          onClick={() => runCreateTag()}
          variant="primary"
          disabled={
            status === 'pending' || !tagName?.length || !!validationError
          }
          isLoading={isLoading}
          loadingLabel={t('creating')}
        >
          {t('create')}
        </Button>
      </ShadcnModalFooter>
    </ShadcnModal>
  )
}
