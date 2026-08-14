const collapseToggleSelector = '[data-ol-toggle="collapse"]'
const dropdownToggleSelector = '[data-ol-toggle="dropdown"]'
const modalToggleSelector = '[data-ol-toggle="modal"]'
const modalDismissSelector = '[data-ol-dismiss="modal"]'

let modalTrigger: HTMLElement | null = null

function getTarget(toggle: HTMLElement) {
  const selector = toggle.dataset.olTarget ?? toggle.getAttribute('href')
  return selector ? document.querySelector<HTMLElement>(selector) : null
}

function toggleCollapse(toggle: HTMLElement) {
  const target = getTarget(toggle)
  if (!target) return

  const expanded = !target.classList.contains('show')
  target.classList.toggle('show', expanded)
  toggle.classList.toggle('collapsed', !expanded)
  toggle.setAttribute('aria-expanded', String(expanded))
}

function getDropdownMenu(toggle: HTMLElement) {
  return toggle.parentElement?.querySelector<HTMLElement>('.dropdown-menu')
}

function closeDropdown(toggle: HTMLElement, restoreFocus = false) {
  const menu = getDropdownMenu(toggle)
  menu?.classList.remove('show')
  toggle.parentElement?.classList.remove('show')
  toggle.setAttribute('aria-expanded', 'false')
  if (restoreFocus) toggle.focus()
}

function closeDropdowns(except?: HTMLElement) {
  document
    .querySelectorAll<HTMLElement>(dropdownToggleSelector)
    .forEach(toggle => {
      if (toggle !== except) closeDropdown(toggle)
    })
}

function openDropdown(toggle: HTMLElement, focusFirstItem = false) {
  const menu = getDropdownMenu(toggle)
  if (!menu) return

  closeDropdowns(toggle)
  menu.classList.add('show')
  toggle.parentElement?.classList.add('show')
  toggle.setAttribute('aria-expanded', 'true')

  if (focusFirstItem) {
    menu
      .querySelector<HTMLElement>(
        'a[href], button:not(:disabled), [tabindex="0"]'
      )
      ?.focus()
  }
}

function closeModal(modal: HTMLElement) {
  modal.classList.remove('show')
  modal.style.removeProperty('display')
  modal.setAttribute('aria-hidden', 'true')
  modal.removeAttribute('aria-modal')
  document.body.classList.remove('modal-open')
  document.querySelector('[data-ol-modal-backdrop]')?.remove()
  modalTrigger?.focus()
  modalTrigger = null
}

function openModal(toggle: HTMLElement) {
  const modal = getTarget(toggle)
  if (!modal) return

  modalTrigger = toggle
  modal.style.display = 'block'
  modal.classList.add('show')
  modal.setAttribute('role', 'dialog')
  modal.removeAttribute('aria-hidden')
  modal.setAttribute('aria-modal', 'true')
  document.body.classList.add('modal-open')

  const backdrop = document.createElement('div')
  backdrop.className = 'modal-backdrop show'
  backdrop.dataset.olModalBackdrop = ''
  document.body.append(backdrop)

  modal
    .querySelector<HTMLElement>(
      'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex="0"]'
    )
    ?.focus()
}

document.addEventListener('click', event => {
  const target = event.target as Element
  const collapseToggle = target.closest<HTMLElement>(collapseToggleSelector)
  if (collapseToggle) {
    event.preventDefault()
    toggleCollapse(collapseToggle)
    return
  }

  const dropdownToggle = target.closest<HTMLElement>(dropdownToggleSelector)
  if (dropdownToggle) {
    event.preventDefault()
    const isOpen = dropdownToggle.getAttribute('aria-expanded') === 'true'
    if (isOpen) closeDropdown(dropdownToggle)
    else openDropdown(dropdownToggle)
    return
  }

  const modalToggle = target.closest<HTMLElement>(modalToggleSelector)
  if (modalToggle) {
    event.preventDefault()
    closeDropdowns()
    openModal(modalToggle)
    return
  }

  const modalDismiss = target.closest<HTMLElement>(modalDismissSelector)
  if (modalDismiss) {
    event.preventDefault()
    const modal = modalDismiss.closest<HTMLElement>('.modal')
    if (modal) closeModal(modal)
    return
  }

  const modal = target.closest<HTMLElement>('.modal.show')
  if (modal && target === modal) {
    closeModal(modal)
    return
  }

  if (target.matches('[data-ol-modal-backdrop]')) {
    const openModalElement = document.querySelector<HTMLElement>('.modal.show')
    if (openModalElement) closeModal(openModalElement)
    return
  }

  closeDropdowns()
})

document.addEventListener('keydown', event => {
  const target = event.target as Element
  const dropdownToggle = target.closest<HTMLElement>(dropdownToggleSelector)

  const openModalElement = document.querySelector<HTMLElement>('.modal.show')
  if (openModalElement && event.key === 'Tab') {
    const focusable = Array.from(
      openModalElement.querySelectorAll<HTMLElement>(
        'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex="0"]'
      )
    ).filter(element => element.getClientRects().length > 0)
    const first = focusable[0]
    const last = focusable.at(-1)

    if (first && last) {
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
  }

  if (dropdownToggle && event.key === 'ArrowDown') {
    event.preventDefault()
    openDropdown(dropdownToggle, true)
    return
  }

  if (event.key === 'Escape') {
    if (openModalElement) {
      event.preventDefault()
      closeModal(openModalElement)
      return
    }

    const openToggle = document.querySelector<HTMLElement>(
      `${dropdownToggleSelector}[aria-expanded="true"]`
    )
    if (openToggle) {
      event.preventDefault()
      closeDropdown(openToggle, true)
    }
  }
})
