function getElementWidth(el: Element) {
  const elComputedStyle = window.getComputedStyle(el)
  const elPaddingX =
    parseFloat(elComputedStyle.paddingLeft) +
    parseFloat(elComputedStyle.paddingRight)
  const elBorderX =
    parseFloat(elComputedStyle.borderLeftWidth) +
    parseFloat(elComputedStyle.borderRightWidth)
  return el.scrollWidth - elPaddingX - elBorderX
}

const tooltipElements = document.querySelectorAll<HTMLElement>(
  '[data-ol-lang-selector-tooltip], [data-ol-tooltip]'
)
tooltipElements.forEach(element => {
  const description =
    element.dataset.olTooltip ??
    element.getAttribute('aria-label') ??
    element.textContent?.trim()
  if (description) element.title = description
})

const possibleBadgeTooltips = document.querySelectorAll('[data-badge-tooltip]')
possibleBadgeTooltips.forEach(element => {
  // Put data-badge-tooltip on .badge-content
  // then tooltip is only shown if content is clipped due to max-width on .badge
  // Due to font loading, the width calculated on page load might change, so we might
  // incorrectly determine a tooltip is not needed. This is why max-width will always be set to none
  // if no tooltip is shown so that content is fully visible in those scenarios.

  if (element.parentElement) {
    const parentWidth = getElementWidth(element.parentElement)
    if (element.scrollWidth > parentWidth) {
      element.setAttribute(
        'title',
        element.getAttribute('aria-label') ?? element.textContent?.trim() ?? ''
      )
    } else {
      element.parentElement.style.maxWidth = 'none'
    }
  }
})
