import React, { useState } from 'react'
import { useTranslation } from 'react-i18next'
import useAsync from '../../../../shared/hooks/use-async'
import {
  getUserFacingMessage,
  postJSON,
} from '../../../../infrastructure/fetch-json'
import { useRefWithAutoFocus } from '../../../../shared/hooks/use-ref-with-auto-focus'
import { useLocation } from '../../../../shared/hooks/use-location'
import Notification from '@/shared/components/shadcn/notification'
import {
  ShadcnModalBody,
  ShadcnModalFooter,
  ShadcnModalHeader,
  ShadcnModalTitle,
} from '@/shared/components/shadcn/modal'
import FormControl from '@/shared/components/shadcn/form-control'
import Button from '@/shared/components/shadcn/button'
import FormLabel from '@/shared/components/shadcn/form-label'
import FormGroup from '@/shared/components/shadcn/form-group'

type NewProjectData = {
  project_id: string
  owner_ref: string
  owner: {
    first_name: string
    last_name: string
    email: string
    id: string
  }
}

type Props = {
  onCancel: () => void
  template?: string
}

function ModalContentNewProjectForm({ onCancel, template = 'none' }: Props) {
  const { t } = useTranslation()
  const { autoFocusedRef } = useRefWithAutoFocus<HTMLInputElement>()
  const [projectName, setProjectName] = useState('')
  const [redirecting, setRedirecting] = useState(false)
  const { isLoading, isError, error, runAsync } = useAsync<NewProjectData>()
  const location = useLocation()

  const createNewProject = () => {
    runAsync(
      postJSON('/project/new', {
        body: {
          projectName,
          template,
        },
      })
    )
      .then(data => {
        if (data.project_id) {
          // prevents clicking on create again between async load of next page and pending state being finished
          setRedirecting(true)
          location.assign(`/project/${data.project_id}`)
        }
      })
      .catch(() => {})
  }

  const handleChangeName = (e: React.ChangeEvent<HTMLInputElement>) => {
    setProjectName(e.currentTarget.value)
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    createNewProject()
  }

  return (
    <>
      <ShadcnModalHeader>
        <ShadcnModalTitle>{t('new_project')}</ShadcnModalTitle>
      </ShadcnModalHeader>

      <ShadcnModalBody>
        {isError && (
          <div className="notification-list">
            <Notification
              type="error"
              content={getUserFacingMessage(error) as string}
            />
          </div>
        )}
        <form onSubmit={handleSubmit}>
          <FormGroup controlId="project-name" className="tw:mb-0">
            <FormLabel>{t('project_name')}</FormLabel>
            <FormControl
              type="text"
              ref={autoFocusedRef}
              onChange={handleChangeName}
              value={projectName}
            />
          </FormGroup>
        </form>
      </ShadcnModalBody>

      <ShadcnModalFooter>
        <Button variant="secondary" onClick={onCancel}>
          {t('cancel')}
        </Button>
        <Button
          variant="primary"
          onClick={createNewProject}
          disabled={projectName === '' || isLoading || redirecting}
          isLoading={isLoading}
          loadingLabel={t('creating')}
        >
          {t('create')}
        </Button>
      </ShadcnModalFooter>
    </>
  )
}

export default ModalContentNewProjectForm
