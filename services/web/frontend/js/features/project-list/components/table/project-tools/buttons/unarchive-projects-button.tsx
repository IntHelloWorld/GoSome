import { memo } from 'react'
import Button from '@/shared/components/shadcn/button'
import { useTranslation } from 'react-i18next'
import { useProjectListContext } from '../../../../context/project-list-context'
import { unarchiveProject } from '../../../../util/api'

function UnarchiveProjectsButton() {
  const { selectedProjects, toggleSelectedProject, updateProjectViewData } =
    useProjectListContext()
  const { t } = useTranslation()

  const handleUnarchiveProjects = async () => {
    for (const project of selectedProjects) {
      await unarchiveProject(project.id)
      toggleSelectedProject(project.id, false)
      updateProjectViewData({ ...project, archived: false })
    }
  }

  return (
    <Button variant="secondary" onClick={handleUnarchiveProjects}>
      {t('unarchive')}
    </Button>
  )
}

export default memo(UnarchiveProjectsButton)
