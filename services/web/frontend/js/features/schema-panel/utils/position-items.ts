import { debounce } from 'lodash'

const GAP_BETWEEN_ENTRIES = 8

export const positionSchemaItems = debounce(
  (element: HTMLDivElement) => {
    const items = Array.from(
      element.querySelectorAll<HTMLDivElement>('.schema-panel-entry, .schema-panel-virtual-entry')
    )

    items.sort((a, b) => Number(a.dataset.pos) - Number(b.dataset.pos))

    if (!items.length) {
      return
    }

    const positions: [HTMLElement, number][] = []

    // Position items from top to bottom, avoiding overlaps
    let bottomLimit = 0
    for (let i = 0; i < items.length; i++) {
      const item = items[i]
      const height = item.offsetHeight
      const desiredTop = Number(item.dataset.top) || 0

      // If this item would overlap with the previous one, push it down
      let top = desiredTop
      if (top < bottomLimit) {
        top = bottomLimit + GAP_BETWEEN_ENTRIES
      }

      positions.push([item, top])
      bottomLimit = top + height
    }

    for (const [item, top] of positions) {
      item.style.top = `${top}px`
    }

    // Dispatch event after DOM update to update connector lines
    requestAnimationFrame(() => {
      element.dispatchEvent(new Event('schema-panel:position'))
    })
  },
  50,
  { leading: false, trailing: true, maxWait: 200 }
)
