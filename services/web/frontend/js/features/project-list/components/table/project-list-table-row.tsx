import { memo } from 'react'
import InlineTags from './cells/inline-tags'
import OwnerCell from './cells/owner-cell'
import LastUpdatedCell from './cells/last-updated-cell'
import ActionsCell from './cells/actions-cell'
import ActionsDropdown from '../dropdown/actions-dropdown'
import { getOwnerName } from '../../util/project'
import { Project } from '../../../../../../types/project/dashboard/api'
import { ProjectCheckbox } from './project-checkbox'
import { ProjectListOwnerName } from '@/features/project-list/components/table/project-list-owner-name'
import { TableCell, TableRow } from '@/shared/components/ui/table'

type ProjectListTableRowProps = {
  project: Project
  selected: boolean
}
function ProjectListTableRow({ project, selected }: ProjectListTableRowProps) {
  const ownerName = getOwnerName(project)

  return (
    <TableRow data-state={selected ? 'selected' : undefined}>
      <TableCell className="dash-cell-checkbox tw:hidden! tw:md:table-cell!">
        <ProjectCheckbox projectId={project.id} projectName={project.name} />
      </TableCell>
      <TableCell className="dash-cell-name">
        <a
          href={`/project/${project.id}`}
          translate="no"
          className="tw:font-medium tw:text-foreground tw:no-underline tw:hover:underline"
        >
          {project.name}
        </a>{' '}
        <InlineTags className="tw:hidden! tw:md:inline!" projectId={project.id} />
      </TableCell>
      <TableCell className="dash-cell-date-owner tw:pb-0 tw:md:hidden!">
        <LastUpdatedCell project={project} />
        {ownerName ? <ProjectListOwnerName ownerName={ownerName} /> : null}
      </TableCell>
      <TableCell className="dash-cell-owner tw:hidden! tw:md:table-cell!">
        <OwnerCell project={project} />
      </TableCell>
      <TableCell className="dash-cell-date tw:hidden! tw:md:table-cell!">
        <LastUpdatedCell project={project} />
      </TableCell>
      <TableCell className="dash-cell-tag tw:pt-0 tw:md:hidden!">
        <InlineTags projectId={project.id} />
      </TableCell>
      <TableCell className="dash-cell-actions">
        <div className="tw:hidden! tw:lg:block!">
          <ActionsCell project={project} />
        </div>
        <div className="tw:lg:hidden!">
          <ActionsDropdown project={project} />
        </div>
      </TableCell>
    </TableRow>
  )
}
export default memo(ProjectListTableRow)
