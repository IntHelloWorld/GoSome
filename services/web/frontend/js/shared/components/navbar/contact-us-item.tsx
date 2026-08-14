import { useTranslation } from 'react-i18next'
import { DropdownItem } from '@/shared/components/shadcn/dropdown-menu'
import {
  type ExtraSegmentations,
  useSendProjectListMB,
} from '@/features/project-list/components/project-list-events'

export default function ContactUsItem({
  showModal,
  location,
}: {
  showModal: (event?: Event) => void
  location: ExtraSegmentations['menu-click']['location']
}) {
  const { t } = useTranslation()
  const sendMB = useSendProjectListMB()

  return (
    <DropdownItem
      onClick={() => {
        sendMB('menu-click', { item: 'contact', location })
        showModal()
      }}
    >
      {t('contact_us')}
    </DropdownItem>
  )
}
