import { ShadcnModal } from '@/shared/components/shadcn/modal'
import ModalContentNewProjectForm from './modal-content-new-project-form'

type ExampleProjectModalProps = {
  onHide: () => void
  returnFocusElementId: string
}

function ExampleProjectModal({
  onHide,
  returnFocusElementId,
}: ExampleProjectModalProps) {
  return (
    <ShadcnModal
      show
      onHide={onHide}
      id="example-project-modal"
      closeOnInteractOutside={false}
      returnFocusElementId={returnFocusElementId}
    >
      <ModalContentNewProjectForm onCancel={onHide} template="example" />
    </ShadcnModal>
  )
}

export default ExampleProjectModal
