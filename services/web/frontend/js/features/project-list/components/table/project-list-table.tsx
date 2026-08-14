import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import ProjectListTableRow from './project-list-table-row'
import { useProjectListContext } from '../../context/project-list-context'
import useSort from '../../hooks/use-sort'
import withContent, { SortBtnProps } from '../sort/with-content'
import { Checkbox } from '@/shared/components/ui/checkbox'
import MaterialIcon from '@/shared/components/material-icon'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/shared/components/ui/table'

function SortBtn({ onClick, text, iconType, screenReaderText }: SortBtnProps) {
  return (
    <button
      className="table-header-sort-btn tw:hidden! tw:md:inline-block!"
      onClick={onClick}
      aria-label={screenReaderText}
    >
      <span>{text}</span>
      {iconType && <MaterialIcon type={iconType} />}
    </button>
  )
}

const SortByButton = withContent(SortBtn)

function ProjectListTable() {
  const { t } = useTranslation()
  const {
    visibleProjects,
    sort,
    selectedProjects,
    selectOrUnselectAllProjects,
  } = useProjectListContext()
  const { handleSort } = useSort()
  const handleAllProjectsCheckedChange = useCallback(
    (checked: boolean | 'indeterminate') => {
      selectOrUnselectAllProjects(checked === true)
    },
    [selectOrUnselectAllProjects]
  )

  const allProjectsSelected =
    visibleProjects.length > 0 &&
    visibleProjects.length === selectedProjects.length
  const someProjectsSelected =
    selectedProjects.length > 0 && !allProjectsSelected

  return (
    <Table
      className="project-dash-table"
      containerClassName="tw:overflow-x-hidden"
    >
      <caption className="tw:sr-only">{t('projects_list')}</caption>
      <TableHeader className="visually-hidden-max-md">
        <TableRow>
          <TableHead
            className="dash-cell-checkbox tw:hidden! tw:md:table-cell!"
            aria-label={t('select_projects')}
          >
            <Checkbox
              onCheckedChange={handleAllProjectsCheckedChange}
              checked={
                someProjectsSelected ? 'indeterminate' : allProjectsSelected
              }
              disabled={visibleProjects.length === 0}
              aria-label={t('select_all_projects')}
            />
          </TableHead>
          <TableHead
            className="dash-cell-name"
            aria-label={t('title')}
            aria-sort={
              sort.by === 'title'
                ? sort.order === 'asc'
                  ? 'ascending'
                  : 'descending'
                : undefined
            }
          >
            <SortByButton
              column="title"
              text={t('title')}
              sort={sort}
              onClick={() => handleSort('title')}
            />
          </TableHead>
          <TableHead
            className="dash-cell-date-owner tw:md:hidden!"
            aria-label={t('date_and_owner')}
          >
            {t('date_and_owner')}
          </TableHead>
          <TableHead
            className="dash-cell-owner tw:hidden! tw:md:table-cell!"
            aria-label={t('owner')}
            aria-sort={
              sort.by === 'owner'
                ? sort.order === 'asc'
                  ? 'ascending'
                  : 'descending'
                : undefined
            }
          >
            <SortByButton
              column="owner"
              text={t('owner')}
              sort={sort}
              onClick={() => handleSort('owner')}
            />
          </TableHead>
          <TableHead
            className="dash-cell-date tw:hidden! tw:md:table-cell!"
            aria-label={t('last_modified')}
            aria-sort={
              sort.by === 'lastUpdated'
                ? sort.order === 'asc'
                  ? 'ascending'
                  : 'descending'
                : undefined
            }
          >
            <SortByButton
              column="lastUpdated"
              text={t('last_modified')}
              sort={sort}
              onClick={() => handleSort('lastUpdated')}
            />
          </TableHead>
          <TableHead className="dash-cell-tag tw:md:hidden!" aria-label={t('tags')}>
            {t('tags')}
          </TableHead>
          <TableHead className="dash-cell-actions" aria-label={t('actions')}>
            {t('actions')}
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {visibleProjects.length > 0 ? (
          visibleProjects.map(p => (
            <ProjectListTableRow
              project={p}
              selected={selectedProjects.some(({ id }) => id === p.id)}
              key={p.id}
            />
          ))
        ) : (
          <TableRow className="no-projects">
            <TableCell className="tw:text-center" colSpan={5}>
              {t('no_projects')}
            </TableCell>
          </TableRow>
        )}
      </TableBody>
    </Table>
  )
}

export default ProjectListTable
