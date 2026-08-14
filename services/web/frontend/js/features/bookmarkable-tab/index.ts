const tabSelector = '[data-ol-bookmarkable-tab], [data-ol-toggle="tab"]'

function showTab(tabEl: HTMLAnchorElement) {
  const tabSet = tabEl.closest('.ol-tabs')
  const targetSelector = tabEl.hash
  const target = document.querySelector<HTMLElement>(targetSelector)

  tabSet?.querySelectorAll<HTMLAnchorElement>(tabSelector).forEach(tab => {
    const active = tab === tabEl
    tab.classList.toggle('active', active)
    tab.setAttribute('aria-selected', String(active))
    tab.tabIndex = active ? 0 : -1
  })

  const tabContent = target?.closest('.tab-content')
  tabContent
    ?.querySelectorAll<HTMLElement>('[role="tabpanel"]')
    .forEach(pane => {
      const active = pane === target
      pane.classList.toggle('active', active)
      pane.hidden = !active
    })
}

function registerTab(tabEl: HTMLAnchorElement) {
  tabEl.addEventListener('click', event => {
    event.preventDefault()
    showTab(tabEl)

    if (tabEl.hasAttribute('data-ol-bookmarkable-tab')) {
      window.history.replaceState(null, '', tabEl.hash)
    }
  })
}

function handleHashChange() {
  const hash = window.location.hash
  if (!hash) return

  // Find the bookmarkable tab that links to the hash
  const tabEl = document.querySelector<HTMLAnchorElement>(
    `[data-ol-bookmarkable-tab][href="${hash}"]`
  )

  if (!tabEl) return
  showTab(tabEl)
}

document.querySelectorAll<HTMLAnchorElement>(tabSelector).forEach(registerTab)

window.addEventListener('hashchange', handleHashChange)
handleHashChange()
