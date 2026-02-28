import { useTranslation } from 'react-i18next'
import { memo } from 'react'
import {
  OLModal,
  OLModalBody,
  OLModalFooter,
  OLModalHeader,
  OLModalTitle,
} from '@/shared/components/ol/ol-modal'
import OLButton from '@/shared/components/ol/ol-button'

type SchemaPanelConfirmDialogOwnProps = {
  show: boolean
  onHide: () => void
  onConfirm: () => void
  onCancel: () => void
}

type SchemaPanelConfirmDialogProps = SchemaPanelConfirmDialogOwnProps

function SchemaPanelConfirmDialog({
  show,
  onHide,
  onConfirm,
  onCancel,
}: SchemaPanelConfirmDialogProps) {
  const { t } = useTranslation()

  const handleHide = () => {
    onCancel()
    onHide()
  }

  const handleConfirm = () => {
    onConfirm()
    onHide()
  }

  return (
    <OLModal show={show} onHide={handleHide}>
      <OLModalHeader>
        <OLModalTitle>{t('confirm_overwrite')}</OLModalTitle>
      </OLModalHeader>

      <OLModalBody className="modal-schema-panel-confirm">
        {t('schema_panel_overwrite_warning')}
      </OLModalBody>

      <OLModalFooter>
        <OLButton variant="secondary" onClick={handleHide}>
          {t('cancel')}
        </OLButton>
        <OLButton variant="primary" onClick={handleConfirm}>
          {t('generate')}
        </OLButton>
      </OLModalFooter>
    </OLModal>
  )
}

export default memo(SchemaPanelConfirmDialog)
