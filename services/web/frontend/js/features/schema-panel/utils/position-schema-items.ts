const DEFAULT_GAP = 8
const DEFAULT_MAX_SHIFT = 180
const DEFAULT_THRESHOLD = 6
const DEFAULT_VIEWPORT_PADDING = 160
const DEFAULT_MAX_VIEWPORT_ITEMS = 6

interface PositionSchemaItem {
  id: string
  height: number
  anchorTop?: number
}

interface LayoutViewport {
  top: number
  bottom: number
  center: number
}

interface PositionSchemaItemsParams {
  items: PositionSchemaItem[]
  viewport: LayoutViewport
  previousTops?: Map<string, number>
  currentParagraphId?: string | null
  hoveredParagraphId?: string | null
  gap?: number
  maxShift?: number
  threshold?: number
  viewportPadding?: number
  maxViewportItems?: number
}

interface PositionSchemaItemsResult {
  tops: Map<string, number>
  totalHeight: number
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

export function positionSchemaItems({
  items,
  viewport,
  previousTops = new Map(),
  currentParagraphId = null,
  hoveredParagraphId = null,
  gap = DEFAULT_GAP,
  maxShift = DEFAULT_MAX_SHIFT,
  threshold = DEFAULT_THRESHOLD,
  viewportPadding = DEFAULT_VIEWPORT_PADDING,
  maxViewportItems = DEFAULT_MAX_VIEWPORT_ITEMS,
}: PositionSchemaItemsParams): PositionSchemaItemsResult {
  const baseTops = new Map<string, number>()
  const activeIds = new Set<string>()
  const tops = new Map<string, number>()
  const desiredTops = new Map<string, number>()

  let runningTop = 0
  for (const item of items) {
    baseTops.set(item.id, runningTop)
    runningTop += item.height + gap
  }

  const minAnchor = viewport.top - viewportPadding
  const maxAnchor = viewport.bottom + viewportPadding
  const rankedByViewport = items
    .filter(item => item.anchorTop !== undefined)
    .map(item => ({
      id: item.id,
      distanceToCenter: Math.abs((item.anchorTop as number) - viewport.center),
      isNearViewport:
        (item.anchorTop as number) >= minAnchor &&
        (item.anchorTop as number) <= maxAnchor,
    }))
    .sort((a, b) => a.distanceToCenter - b.distanceToCenter)

  for (const candidate of rankedByViewport) {
    if (candidate.isNearViewport) {
      activeIds.add(candidate.id)
    }
  }

  for (const candidate of rankedByViewport) {
    if (activeIds.size >= maxViewportItems) {
      break
    }
    activeIds.add(candidate.id)
  }

  if (hoveredParagraphId) {
    activeIds.add(hoveredParagraphId)
  }
  if (currentParagraphId) {
    activeIds.add(currentParagraphId)
  }

  let pivotIndex = currentParagraphId
    ? items.findIndex(item => item.id === currentParagraphId)
    : -1

  if (pivotIndex === -1) {
    pivotIndex = hoveredParagraphId
      ? items.findIndex(item => item.id === hoveredParagraphId)
      : -1
  }

  if (pivotIndex === -1) {
    const nearestActive = items.findIndex(item => activeIds.has(item.id))
    pivotIndex = nearestActive === -1 ? 0 : nearestActive
  }

  for (const item of items) {
    const baseTop = baseTops.get(item.id) ?? 0
    const previousTop = previousTops.get(item.id)

    if (item.anchorTop === undefined) {
      desiredTops.set(item.id, previousTop ?? baseTop)
      continue
    }

    const useRawAnchor = activeIds.has(item.id)
    const anchoredTop = useRawAnchor
      ? item.anchorTop
      : clamp(item.anchorTop, baseTop - maxShift, baseTop + maxShift)
    const stableTop =
      previousTop !== undefined && Math.abs(anchoredTop - previousTop) < threshold
        ? previousTop
        : anchoredTop

    desiredTops.set(item.id, stableTop)
  }

  if (!items.length || pivotIndex < 0) {
    return { tops, totalHeight: 0 }
  }

  const pivotItem = items[pivotIndex]
  const pivotTop = Math.max(0, desiredTops.get(pivotItem.id) ?? baseTops.get(pivotItem.id) ?? 0)
  tops.set(pivotItem.id, pivotTop)

  let topLimit = pivotTop
  for (let index = pivotIndex - 1; index >= 0; index--) {
    const item = items[index]
    const height = item.height
    const desiredTop = desiredTops.get(item.id) ?? baseTops.get(item.id) ?? 0
    const desiredBottom = desiredTop + height
    const finalTop =
      desiredBottom > topLimit
        ? topLimit - height - gap
        : desiredTop

    tops.set(item.id, finalTop)
    topLimit = finalTop
  }

  let bottomLimit = pivotTop + pivotItem.height
  for (let index = pivotIndex + 1; index < items.length; index++) {
    const item = items[index]
    const desiredTop = desiredTops.get(item.id) ?? baseTops.get(item.id) ?? 0
    const finalTop =
      desiredTop < bottomLimit
        ? bottomLimit + gap
        : desiredTop

    tops.set(item.id, finalTop)
    bottomLimit = finalTop + item.height
  }

  let totalHeight = 0
  for (const item of items) {
    const top = tops.get(item.id) ?? 0
    totalHeight = Math.max(totalHeight, top + item.height)
  }

  return { tops, totalHeight }
}
