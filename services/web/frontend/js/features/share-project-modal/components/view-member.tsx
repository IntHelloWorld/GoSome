import MemberPrivileges from './member-privileges'
import OLRow from '@/shared/components/ol/ol-row'
import OLCol from '@/shared/components/ol/ol-col'
import MaterialIcon from '@/shared/components/material-icon'
import { ProjectMember } from '@/shared/context/types/project-metadata'

export default function ViewMember({ member }: { member: ProjectMember }) {
  return (
    <OLRow className="project-member">
      <OLCol xs={12} sm={8}>
        <div className="project-member-email-icon">
          <MaterialIcon type="person" />
          <div className="email-warning tw:min-w-0 tw:wrap-break-word">
            {member.email}
          </div>
        </div>
      </OLCol>
      <OLCol xs={12} sm={4} className="tw:mt-1 tw:sm:mt-0 tw:sm:text-end">
        <MemberPrivileges privileges={member.privileges} />
      </OLCol>
    </OLRow>
  )
}
