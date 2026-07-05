export const SCHEMA_PANEL_VIEW_REQUEST_EVENT = 'schema-panel:view-request'

export type SchemaPanelViewRequest = {
  view: 'cur_file' | 'overview'
}

export function requestSchemaPanelView(view: SchemaPanelViewRequest['view']) {
  window.dispatchEvent(
    new CustomEvent<SchemaPanelViewRequest>(SCHEMA_PANEL_VIEW_REQUEST_EVENT, {
      detail: { view },
    })
  )
}

export function isSchemaPanelViewRequest(
  event: Event
): event is CustomEvent<SchemaPanelViewRequest> {
  return (
    event instanceof CustomEvent &&
    (event.detail?.view === 'cur_file' || event.detail?.view === 'overview')
  )
}
