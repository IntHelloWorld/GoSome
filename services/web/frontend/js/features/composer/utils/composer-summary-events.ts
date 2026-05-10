export const COMPOSER_SUMMARY_DELETED_EVENT = 'composer-summary-deleted'

export interface ComposerSummaryDeletedDetail {
  projectId: string
  docId: string
  paragraphId: string
}

export function dispatchComposerSummaryDeleted(
  detail: ComposerSummaryDeletedDetail
) {
  window.dispatchEvent(
    new CustomEvent<ComposerSummaryDeletedDetail>(
      COMPOSER_SUMMARY_DELETED_EVENT,
      { detail }
    )
  )
}

export function isComposerSummaryDeletedEvent(
  event: Event
): event is CustomEvent<ComposerSummaryDeletedDetail> {
  return event.type === COMPOSER_SUMMARY_DELETED_EVENT
}
