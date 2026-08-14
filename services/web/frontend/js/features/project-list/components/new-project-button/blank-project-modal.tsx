import ModalContentNewProjectForm from './modal-content-new-project-form'
import { ShadcnModal } from '@/shared/components/shadcn/modal'

type BlankProjectModalProps = {
  onHide: () => void
  returnFocusElementId: string
}

function BlankProjectModal({
  onHide,
  returnFocusElementId,
}: BlankProjectModalProps) {
  return (
    <ShadcnModal
      show
      onHide={onHide}
      id="blank-project-modal"
      closeOnInteractOutside={false}
      returnFocusElementId={returnFocusElementId}
    >
      <ModalContentNewProjectForm onCancel={onHide} />
    </ShadcnModal>
  )
}

export default BlankProjectModal
