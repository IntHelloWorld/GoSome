import { useProjectContext } from '@/shared/context/project-context'
import { useTranslation } from 'react-i18next'
import OLRow from '@/shared/components/ol/ol-row'
import OLCol from '@/shared/components/ol/ol-col'
import MaterialIcon from '@/shared/components/material-icon'

export default function OwnerInfo() {
  const { t } = useTranslation()
  const { project } = useProjectContext()

  return (
    <OLRow className="project-member">
      <OLCol xs={12} sm={8}>
        <div className="project-member-email-icon">
          <MaterialIcon type="person" />
          <div className="email-warning tw:min-w-0 tw:wrap-break-word">
            {project?.owner.email}
          </div>
        </div>
      </OLCol>
      <OLCol xs={12} sm={4} className="tw:mt-1 tw:sm:mt-0 tw:sm:text-end">
        {t('owner')}
      </OLCol>
    </OLRow>
  )
}
