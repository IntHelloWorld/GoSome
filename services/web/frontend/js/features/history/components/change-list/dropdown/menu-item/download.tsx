import { useTranslation } from 'react-i18next'
import OLDropdownMenuItem from '@/shared/components/ol/ol-dropdown-menu-item'
import AppIcon from '@/shared/components/app-icon'

type DownloadProps = {
  projectId: string
  version: number
  closeDropdown: () => void
}

function Download({
  version,
  projectId,
  closeDropdown,
  ...props
}: DownloadProps) {
  const { t } = useTranslation()

  return (
    <OLDropdownMenuItem
      href={`/project/${projectId}/version/${version}/zip`}
      download={`${projectId}_v${version}.zip`}
      rel="noreferrer"
      onClick={closeDropdown}
      leadingIcon={<AppIcon name="download" />}
      {...props}
    >
      {t('history_download_this_version')}
    </OLDropdownMenuItem>
  )
}

export default Download
