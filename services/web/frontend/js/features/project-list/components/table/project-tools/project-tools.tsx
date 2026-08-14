import { memo } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectListContext } from '../../../context/project-list-context'
import ArchiveProjectsButton from './buttons/archive-projects-button'
import DownloadProjectsButton from './buttons/download-projects-button'
import ProjectToolsMoreDropdownButton from './buttons/project-tools-more-dropdown-button'
import TagsDropdown from './buttons/tags-dropdown'
import TrashProjectsButton from './buttons/trash-projects-button'
import UnarchiveProjectsButton from './buttons/unarchive-projects-button'
import UntrashProjectsButton from './buttons/untrash-projects-button'
import DeleteLeaveProjectsButton from './buttons/delete-leave-projects-button'
import LeaveProjectsButton from './buttons/leave-projects-button'
import DeleteProjectsButton from './buttons/delete-projects-button'

function ProjectToolsGroup({
  children,
  label,
}: React.PropsWithChildren<{ label: string }>) {
  return (
    <div
      role="group"
      aria-label={label}
      className="tw:flex tw:items-center tw:gap-1"
    >
      {children}
    </div>
  )
}

function ProjectTools() {
  const { t } = useTranslation()
  const { filter, selectedProjects } = useProjectListContext()

  return (
    <div
      role="toolbar"
      aria-label={t('toolbar_selected_projects')}
      className="tw:flex tw:flex-wrap tw:items-center tw:gap-2"
    >
      <ProjectToolsGroup
        label={t('toolbar_selected_projects_management_actions')}
      >
        <DownloadProjectsButton />
        {filter !== 'archived' && <ArchiveProjectsButton />}
        {filter !== 'trashed' && <TrashProjectsButton />}
      </ProjectToolsGroup>

      {(filter === 'trashed' || filter === 'archived') && (
        <ProjectToolsGroup label={t('toolbar_selected_projects_restore')}>
          {filter === 'trashed' && <UntrashProjectsButton />}
          {filter === 'archived' && <UnarchiveProjectsButton />}
        </ProjectToolsGroup>
      )}

      {filter === 'trashed' && (
        <ProjectToolsGroup label={t('toolbar_selected_projects_remove')}>
          <LeaveProjectsButton />
          <DeleteProjectsButton />
          <DeleteLeaveProjectsButton />
        </ProjectToolsGroup>
      )}

      {!['archived', 'trashed'].includes(filter) && <TagsDropdown />}

      {selectedProjects.length === 1 &&
        filter !== 'archived' &&
        filter !== 'trashed' && <ProjectToolsMoreDropdownButton />}
    </div>
  )
}

export default memo(ProjectTools)
