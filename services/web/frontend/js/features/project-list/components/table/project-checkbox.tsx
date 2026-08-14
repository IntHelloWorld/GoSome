import { memo, useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectListContext } from '@/features/project-list/context/project-list-context'
import { Checkbox } from '@/shared/components/ui/checkbox'

export const ProjectCheckbox = memo<{ projectId: string; projectName: string }>(
  ({ projectId, projectName }) => {
    const { t } = useTranslation()
    const { selectedProjectIds, toggleSelectedProject } =
      useProjectListContext()

    const handleCheckedChange = useCallback(
      (checked: boolean | 'indeterminate') => {
        toggleSelectedProject(projectId, checked === true)
      },
      [projectId, toggleSelectedProject]
    )

    return (
      <Checkbox
        onCheckedChange={handleCheckedChange}
        checked={selectedProjectIds.has(projectId)}
        aria-label={t('select_project', { project: projectName })}
        data-project-id={projectId}
      />
    )
  }
)

ProjectCheckbox.displayName = 'ProjectCheckbox'
