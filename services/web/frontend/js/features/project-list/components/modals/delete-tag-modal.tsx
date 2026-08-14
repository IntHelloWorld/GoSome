import { useCallback, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { Tag } from '../../../../../../app/src/Features/Tags/types'
import useAsync from '../../../../shared/hooks/use-async'
import { deleteTag } from '../../util/api'
import { debugConsole } from '@/utils/debugging'
import {
  ShadcnModal,
  ShadcnModalBody,
  ShadcnModalFooter,
  ShadcnModalHeader,
  ShadcnModalTitle,
} from '@/shared/components/shadcn/modal'
import Button from '@/shared/components/shadcn/button'
import Notification from '@/shared/components/shadcn/notification'

type DeleteTagModalProps = {
  id: string
  tag?: Tag
  onDelete: (tagId: string) => void
  onClose: () => void
}

export default function DeleteTagModal({
  id,
  tag,
  onDelete,
  onClose,
}: DeleteTagModalProps) {
  const { t } = useTranslation()
  const { isLoading, isError, reset, runAsync } = useAsync()

  useEffect(() => {
    if (!tag) reset()
  }, [reset, tag])

  const runDeleteTag = useCallback(
    (tagId: string) => {
      runAsync(deleteTag(tagId))
        .then(() => {
          onDelete(tagId)
        })
        .catch(debugConsole.error)
    },
    [runAsync, onDelete]
  )

  if (!tag) {
    return null
  }

  return (
    <ShadcnModal show onHide={onClose} id={id} closeOnInteractOutside={false}>
      <ShadcnModalHeader>
        <ShadcnModalTitle>{t('delete_tag')}</ShadcnModalTitle>
      </ShadcnModalHeader>

      <ShadcnModalBody>
        {t('about_to_delete_tag')}
        <ul>
          <li>{tag.name}</li>
        </ul>
        {isError && (
          <Notification
            className="tw:mt-4"
            type="error"
            content={t('generic_something_went_wrong')}
          />
        )}
      </ShadcnModalBody>

      <ShadcnModalFooter>
        <Button variant="secondary" onClick={onClose} disabled={isLoading}>
          {t('cancel')}
        </Button>
        <Button
          onClick={() => runDeleteTag(tag._id)}
          variant="danger"
          disabled={isLoading}
          isLoading={isLoading}
          loadingLabel={t('deleting')}
        >
          {t('delete')}
        </Button>
      </ShadcnModalFooter>
    </ShadcnModal>
  )
}
