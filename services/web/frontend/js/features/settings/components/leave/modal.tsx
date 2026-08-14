import { useState, useCallback } from 'react'
import LeaveModalContent from './modal-content'
import { ShadcnModal } from '@/shared/components/shadcn/modal'

type LeaveModalProps = {
  isOpen: boolean
  handleClose: () => void
}

function LeaveModal({ isOpen, handleClose }: LeaveModalProps) {
  const [inFlight, setInFlight] = useState(false)

  const handleHide = useCallback(() => {
    if (!inFlight) {
      handleClose()
    }
  }, [handleClose, inFlight])

  return (
    <ShadcnModal show={isOpen} onHide={handleHide} id="leave-modal">
      <LeaveModalContent
        handleHide={handleHide}
        inFlight={inFlight}
        setInFlight={setInFlight}
      />
    </ShadcnModal>
  )
}

export default LeaveModal
