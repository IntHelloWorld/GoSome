import { FC } from 'react'
import {
  FigureModalSource,
  useFigureModalContext,
} from './figure-modal-context'
import { useTranslation } from 'react-i18next'
import getMeta from '@/utils/meta'
import AppIcon, { type AppIconName } from '@/shared/components/app-icon'
import { usePermissionsContext } from '@/features/ide-react/context/permissions-context'

export const FigureModalSourcePicker: FC = () => {
  const { t } = useTranslation()
  const {
    hasLinkedProjectFileFeature,
    hasLinkedProjectOutputFileFeature,
    hasLinkUrlFeature,
  } = getMeta('ol-ExposedSettings')

  const { write } = usePermissionsContext()
  const { onInsert } = useFigureModalContext()

  return (
    <div className="figure-modal-source-button-grid">
      {write && (
        <FigureModalSourceButton
          type={FigureModalSource.FILE_UPLOAD}
          title={
            onInsert ? t('upload_from_computer') : t('replace_from_computer')
          }
          icon="upload"
        />
      )}
      <FigureModalSourceButton
        type={FigureModalSource.FILE_TREE}
        title={
          onInsert ? t('from_project_files') : t('replace_from_project_files')
        }
        icon="inbox"
      />
      {write &&
        (hasLinkedProjectFileFeature || hasLinkedProjectOutputFileFeature) && (
          <FigureModalSourceButton
            type={FigureModalSource.OTHER_PROJECT}
            title={
              onInsert
                ? t('from_another_project')
                : t('replace_from_another_project')
            }
            icon="folder_open"
          />
        )}
      {write && hasLinkUrlFeature && (
        <FigureModalSourceButton
          type={FigureModalSource.FROM_URL}
          title={onInsert ? t('from_url') : t('replace_from_url')}
          icon="public"
        />
      )}
    </div>
  )
}

const FigureModalSourceButton: FC<{
  type: FigureModalSource
  title: string
  icon: AppIconName
}> = ({ type, title, icon }) => {
  const { dispatch } = useFigureModalContext()
  return (
    <button
      type="button"
      className="figure-modal-source-button"
      onClick={() => {
        dispatch({ source: type, sourcePickerShown: false, getPath: undefined })
      }}
    >
      <AppIcon name={icon} className="figure-modal-source-button-icon" />
      <span className="figure-modal-source-button-title">{title}</span>
      <AppIcon name="chevron_right" />
    </button>
  )
}
