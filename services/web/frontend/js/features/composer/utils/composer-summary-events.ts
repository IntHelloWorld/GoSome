export const COMPOSER_SUMMARY_DELETED_EVENT = 'composer-summary-deleted'
export const COMPOSER_SUMMARIES_REFRESH_EVENT = 'composer-summaries-refresh'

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

export interface ComposerSummariesRefreshDetail {
  projectId: string
  resetComposerState?: boolean
}

export function dispatchComposerSummariesRefresh(
  detail: ComposerSummariesRefreshDetail
) {
  window.dispatchEvent(
    new CustomEvent<ComposerSummariesRefreshDetail>(
      COMPOSER_SUMMARIES_REFRESH_EVENT,
      { detail }
    )
  )
}

export function isComposerSummariesRefreshEvent(
  event: Event
): event is CustomEvent<ComposerSummariesRefreshDetail> {
  return event.type === COMPOSER_SUMMARIES_REFRESH_EVENT
}
