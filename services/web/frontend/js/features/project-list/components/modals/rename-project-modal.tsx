import {
  FormEvent,
  memo,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import * as eventTracking from '../../../../infrastructure/event-tracking'
import { Project } from '../../../../../../types/project/dashboard/api'
import { renameProject } from '../../util/api'
import useAsync from '../../../../shared/hooks/use-async'
import { useProjectListContext } from '../../context/project-list-context'
import { getUserFacingMessage } from '../../../../infrastructure/fetch-json'
import { debugConsole } from '@/utils/debugging'
import { isSmallDevice } from '../../../../infrastructure/event-tracking'
import Notification from '@/shared/components/shadcn/notification'
import {
  ShadcnModal,
  ShadcnModalBody,
  ShadcnModalFooter,
  ShadcnModalHeader,
  ShadcnModalTitle,
} from '@/shared/components/shadcn/modal'
import Button from '@/shared/components/shadcn/button'
import FormGroup from '@/shared/components/shadcn/form-group'
import FormLabel from '@/shared/components/shadcn/form-label'
import FormControl from '@/shared/components/shadcn/form-control'

type RenameProjectModalProps = {
  handleCloseModal: () => void
  project: Project
  showModal: boolean
}

function RenameProjectModal({
  handleCloseModal,
  showModal,
  project,
}: RenameProjectModalProps) {
  const { t } = useTranslation()
  const [newProjectName, setNewProjectName] = useState(project.name)
  const { error, isError, isLoading, reset, runAsync } = useAsync()
  const { toggleSelectedProject, updateProjectViewData } =
    useProjectListContext()

  useEffect(() => {
    if (showModal) {
      eventTracking.sendMB('project-list-page-interaction', {
        action: 'rename',
        projectId: project.id,
        isSmallDevice,
      })
    }
  }, [showModal, project.id])

  const isValid = useMemo(
    () => newProjectName !== project.name && newProjectName.trim().length > 0,
    [newProjectName, project]
  )

  useEffect(() => {
    if (showModal) {
      setNewProjectName(project.name)
    } else {
      reset()
    }
  }, [project.name, reset, showModal])

  const handleSubmit = useCallback(
    (event: FormEvent) => {
      event.preventDefault()

      if (!isValid) return

      runAsync(renameProject(project.id, newProjectName))
        .then(() => {
          toggleSelectedProject(project.id, false)
          updateProjectViewData({
            ...project,
            name: newProjectName,
          })
          handleCloseModal()
        })
        .catch(debugConsole.error)
    },
    [
      handleCloseModal,
      isValid,
      newProjectName,
      project,
      runAsync,
      toggleSelectedProject,
      updateProjectViewData,
    ]
  )

  const handleOnChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    setNewProjectName(event.target.value)
  }

  return (
    <ShadcnModal
      show={showModal}
      onHide={handleCloseModal}
      id="rename-project-modal"
      initialFocusElementId="rename-project-form-name"
      closeOnInteractOutside={false}
    >
      <ShadcnModalHeader>
        <ShadcnModalTitle>{t('rename_project')}</ShadcnModalTitle>
      </ShadcnModalHeader>
      <ShadcnModalBody>
        {isError && (
          <div className="tw:mb-4">
            <Notification
              type="error"
              content={getUserFacingMessage(error) as string}
            />
          </div>
        )}
        <form id="rename-project-form" onSubmit={handleSubmit}>
          <FormGroup controlId="rename-project-form-name" className="tw:mb-0">
            <FormLabel>{t('new_name')}</FormLabel>
            <FormControl
              type="text"
              required
              value={newProjectName}
              onChange={handleOnChange}
            />
          </FormGroup>
        </form>
      </ShadcnModalBody>
      <ShadcnModalFooter>
        <Button variant="secondary" onClick={handleCloseModal}>
          {t('cancel')}
        </Button>
        <Button
          variant="primary"
          type="submit"
          form="rename-project-form"
          disabled={isLoading || !isValid}
        >
          {t('rename')}
        </Button>
      </ShadcnModalFooter>
    </ShadcnModal>
  )
}

export default memo(RenameProjectModal)
