import { useTranslation } from 'react-i18next'
import iconTypeFromName, {
  newEditorIconTypeFromName,
} from '../util/icon-type-from-name'
import classnames from 'classnames'
import AppIcon from '@/shared/components/app-icon'
import { useIsNewEditorEnabled } from '@/features/ide-redesign/utils/new-editor-utils'

function FileTreeIcon({
  isLinkedFile,
  name,
}: {
  name: string
  isLinkedFile?: boolean
}) {
  const { t } = useTranslation()

  const className = classnames('file-tree-icon', {
    'linked-file-icon': isLinkedFile,
  })

  const newEditor = useIsNewEditorEnabled()

  if (newEditor) {
    return (
      <>
        <AppIcon
          name={newEditorIconTypeFromName(name)}
          className={className}
        />
        {isLinkedFile && (
          <AppIcon
            name="open_in_new"
            modifier="rotate-180"
            className="linked-file-highlight"
            accessibilityLabel={t('linked_file')}
          />
        )}
      </>
    )
  }

  return (
    <>
      &nbsp;
      <AppIcon name={iconTypeFromName(name)} className={className} />
      {isLinkedFile && (
        <AppIcon
          name="open_in_new"
          modifier="rotate-180"
          className="linked-file-highlight"
          accessibilityLabel={t('linked_file')}
        />
      )}
    </>
  )
}

export default FileTreeIcon
