import AppIcon from '@/shared/components/app-icon'
import { FC, memo, forwardRef } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Dropdown,
  DropdownItem,
  DropdownMenu,
  DropdownToggle,
} from '@/shared/components/dropdown/dropdown-menu'
import { cn } from '@/lib/utils'
import { Button } from '@/shared/components/ui/button'

const ReviewPanelCommentDropdownToggleButton = forwardRef<
  HTMLButtonElement,
  React.ComponentProps<typeof Button>
>((props, ref) => (
  <Button
    {...props}
    ref={ref}
    type="button"
    variant="ghost"
    size="icon-xs"
    className={cn(props.className, 'review-panel-action-button')}
  />
))
ReviewPanelCommentDropdownToggleButton.displayName =
  'ReviewPanelCommentDropdownToggleButton'

const ReviewPanelCommentOptions: FC<{
  onEdit: () => void
  onDelete: () => void
  id: string
  canEdit: boolean
  canDelete: boolean
}> = ({ onEdit, onDelete, id, canEdit, canDelete }) => {
  const { t } = useTranslation()

  if (!canEdit && !canDelete) {
    return null
  }

  return (
    <Dropdown align="end">
      <DropdownToggle
        tabIndex={0}
        as={ReviewPanelCommentDropdownToggleButton}
        id={`review-panel-comment-options-btn-${id}`}
      >
        <AppIcon
          name="more_vert"
          className="review-panel-entry-actions-icon"
          accessibilityLabel={t('more_options')}
        />
      </DropdownToggle>
      <DropdownMenu flip={false}>
        {canEdit && (
          <li role="none">
            <DropdownItem as="button" onClick={onEdit}>
              {t('edit')}
            </DropdownItem>
          </li>
        )}
        {canDelete && (
          <li role="none">
            <DropdownItem as="button" onClick={onDelete}>
              {t('delete')}
            </DropdownItem>
          </li>
        )}
      </DropdownMenu>
    </Dropdown>
  )
}

export default memo(ReviewPanelCommentOptions)
