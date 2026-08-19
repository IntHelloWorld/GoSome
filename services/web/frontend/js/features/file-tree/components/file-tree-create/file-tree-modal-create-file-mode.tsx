import classnames from 'classnames'
import { useFileTreeActionable } from '../../contexts/file-tree-actionable'
import * as eventTracking from '../../../../infrastructure/event-tracking'
import OLButton from '@/shared/components/ol/ol-button'
import type { AppIconName } from '@/shared/components/app-icon'

export default function FileTreeModalCreateFileMode({
  mode,
  icon,
  label,
}: {
  mode: string
  icon: AppIconName
  label: string
}) {
  const { newFileCreateMode, startCreatingFile } = useFileTreeActionable()

  const handleClick = () => {
    startCreatingFile(mode)
    eventTracking.sendMB('file-modal-click', { method: mode })
  }

  return (
    <li className={classnames({ active: newFileCreateMode === mode })}>
      <OLButton
        variant="link"
        onClick={handleClick}
        className="modal-new-file-mode"
        leadingIcon={icon}
      >
        {label}
      </OLButton>
    </li>
  )
}
