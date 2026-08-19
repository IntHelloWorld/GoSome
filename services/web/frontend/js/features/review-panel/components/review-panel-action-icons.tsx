import { memo } from 'react'
import AppIcon from '@/shared/components/app-icon'

export const AddIcon = memo(function AddIcon() {
  return (
    <AppIcon
      className="review-panel-entry-icon review-panel-entry-change-icon review-panel-entry-icon-accept"
      name="add_circle"
    />
  )
})

export const DeleteIcon = memo(function DeleteIcon() {
  return (
    <AppIcon
      className="review-panel-entry-icon review-panel-entry-change-icon review-panel-entry-icon-reject"
      name="delete"
    />
  )
})

export const EditIcon = memo(function EditIcon() {
  return (
    <AppIcon
      className="review-panel-entry-icon review-panel-entry-change-icon review-panel-entry-icon-changed"
      name="edit"
    />
  )
})
