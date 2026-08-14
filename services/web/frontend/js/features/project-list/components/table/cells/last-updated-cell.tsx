import { formatDate, fromNowDate } from '../../../../../utils/dates'
import { Project } from '../../../../../../../types/project/dashboard/api'
import { LastUpdatedBy } from '@/features/project-list/components/table/cells/last-updated-by'
import ShadcnTooltip from '@/shared/components/shadcn/tooltip'
import { useTranslation } from 'react-i18next'

type LastUpdatedCellProps = {
  project: Project
}

export default function LastUpdatedCell({ project }: LastUpdatedCellProps) {
  const { i18n } = useTranslation()
  const lastUpdatedDate = fromNowDate(project.lastUpdated, i18n.language)

  const tooltipText = formatDate(project.lastUpdated, undefined, i18n.language)
  return (
    <ShadcnTooltip
      key={`tooltip-last-updated-${project.id}`}
      id={`tooltip-last-updated-${project.id}`}
      description={tooltipText}
      overlayProps={{ placement: 'top', trigger: ['hover', 'focus'] }}
    >
      {project.lastUpdatedBy ? (
        <span translate="no">
          <LastUpdatedBy
            lastUpdatedBy={project.lastUpdatedBy}
            lastUpdatedDate={lastUpdatedDate}
          />
        </span>
      ) : (
        <span>{lastUpdatedDate}</span>
      )}
    </ShadcnTooltip>
  )
}
