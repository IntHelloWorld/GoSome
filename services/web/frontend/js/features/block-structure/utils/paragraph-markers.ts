import {
  formatBlockEnvironmentEndMarker,
  formatBlockEnvironmentStartMarker,
  formatContentEndMarker,
  formatContentStartMarker,
  isBlockEnvironmentEndMarker,
  isContentEndMarker,
  isContentStartMarker,
  parseBlockEnvironmentEndMarker,
  parseBlockEnvironmentStartMarker,
  parseContentEndMarker,
  parseContentStartMarker,
  scanLines,
} from './composer-marker-lines'
import {
  findCompleteUncommentedLatexEnvironments,
  rangeContainsCompleteUncommentedLatexEnvironment,
} from './latex-comments'
import {
  createComposerShortIdAllocator,
  getComposerShortIdPrefix,
} from './composer-block-id-pool'

interface ContentRegion {
  id: string
  from: number
  to: number
  type: 'paragraph' | 'figure' | 'table'
}

interface ContentStartMarkerLine {
  from: number
  to: number
  text: string
  id: string | null
}

export function createBlockParagraphId() {
  return 'para1'
}

export function getParagraphMarkerIdChanges(
  text: string,
  reservedIds: Iterable<string> = []
) {
  const changes: Array<{ from: number; to: number; insert: string }> = []
  const allocator = createComposerShortIdAllocator(reservedIds)
  let currentStart: ContentStartMarkerLine | null = null

  for (const line of scanLines(text)) {
    const startMarker = parseContentStartMarker(line.text)
    if (startMarker) {
      currentStart = {
        from: line.from,
        to: line.to,
        text: line.text,
        id: startMarker.id,
      }
      continue
    }

    if (!currentStart) {
      continue
    }

    const endMarker = parseContentEndMarker(line.text)
    if (!endMarker) {
      continue
    }

    const nextId = allocator.claimOrAllocate(currentStart.id, 'para')
    if (
      currentStart.id !== nextId ||
      currentStart.text.trim() !== formatContentStartMarker(nextId)
    ) {
      changes.push({
        from: currentStart.from,
        to: currentStart.to,
        insert: formatContentStartMarker(nextId),
      })
    }
    if (
      endMarker.id !== nextId ||
      line.text.trim() !== formatContentEndMarker(nextId)
    ) {
      changes.push({
        from: line.from,
        to: line.to,
        insert: formatContentEndMarker(nextId),
      })
    }
    currentStart = null
  }

  changes.sort((left, right) => right.from - left.from)
  return changes
}

export function findContentRegions(text: string): ContentRegion[] {
  const regions: ContentRegion[] = []
  let currentRegion: {
    id: string
    from: number
    type: ContentRegion['type']
  } | null = null
  const lines = scanLines(text)
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const lineText = line.text
    const startMarker = parseContentStartMarker(lineText)
    const environmentStartMarker = parseBlockEnvironmentStartMarker(lineText)
    if (startMarker) {
      if (i + 1 < lines.length) {
        currentRegion = {
          id: startMarker.id,
          from: line.to + 1,
          type: 'paragraph',
        }
      }
    } else if (environmentStartMarker) {
      if (i + 1 < lines.length) {
        currentRegion = {
          id: environmentStartMarker.id,
          from: line.to + 1,
          type: environmentStartMarker.type,
        }
      }
    } else if (isContentEndMarker(lineText) || isBlockEnvironmentEndMarker(lineText)) {
      if (currentRegion !== null) {
        const endMarker =
          parseContentEndMarker(lineText) ?? parseBlockEnvironmentEndMarker(lineText)
        if (endMarker?.id !== currentRegion.id) {
          currentRegion = null
          continue
        }
        const regionEnd = line.from > 0 ? line.from - 1 : line.from
        if (regionEnd >= currentRegion.from) {
          regions.push({ ...currentRegion, to: regionEnd })
        }
        currentRegion = null
      }
    }
  }

  return regions
}

export function getTypedBlockMarkerIdChanges(
  text: string,
  type: 'figure' | 'table',
  reservedIds: Iterable<string> = []
) {
  const prefix = type === 'figure' ? 'fig' : 'tbl'
  const changes: Array<{ from: number; to: number; insert: string }> = []
  const allocator = createComposerShortIdAllocator(reservedIds)
  const envName = type === 'figure' ? 'figure\\*?' : 'table\\*?'
  let currentStart:
    | { id: string | null; from: number; to: number; text: string }
    | null = null

  for (const line of scanLines(text)) {
    const startMarker = parseBlockEnvironmentStartMarker(line.text)
    if (startMarker?.type === type) {
      currentStart = {
        id: startMarker.id,
        from: line.from,
        to: line.to,
        text: line.text,
      }
      continue
    }

    if (!currentStart) continue

    const endMarker = parseBlockEnvironmentEndMarker(line.text)
    if (endMarker?.type !== type) continue

    const regionFrom = currentStart.to + 1
    const regionTo = line.from > regionFrom ? line.from - 1 : regionFrom
    if (
      !rangeContainsCompleteUncommentedLatexEnvironment(
        text,
        envName,
        regionFrom,
        regionTo
      )
    ) {
      changes.push({
        from: line.from,
        to: getLineDeleteTo(text, line.to),
        insert: '',
      })
      changes.push({
        from: currentStart.from,
        to: getLineDeleteTo(text, currentStart.to),
        insert: '',
      })
      currentStart = null
      continue
    }

    const nextId = allocator.claimOrAllocate(
      getComposerShortIdPrefix(currentStart.id ?? '') === prefix
        ? currentStart.id
        : null,
      prefix
    )
    if (
      currentStart.id !== nextId ||
      currentStart.text.trim() !== formatBlockEnvironmentStartMarker(nextId, type)
    ) {
      changes.push({
        from: currentStart.from,
        to: currentStart.to,
        insert: formatBlockEnvironmentStartMarker(nextId, type),
      })
    }
    if (
      endMarker.id !== nextId ||
      line.text.trim() !== formatBlockEnvironmentEndMarker(nextId, type)
    ) {
      changes.push({
        from: line.from,
        to: line.to,
        insert: formatBlockEnvironmentEndMarker(nextId, type),
      })
    }
    currentStart = null
  }

  changes.sort((left, right) => right.from - left.from)
  return changes
}

function getLineStart(text: string, index: number) {
  return text.lastIndexOf('\n', Math.max(0, index - 1)) + 1
}

function getLineEnd(text: string, index: number) {
  const lineEnd = text.indexOf('\n', index)
  return lineEnd === -1 ? text.length : lineEnd
}

function getLineDeleteTo(text: string, lineTo: number) {
  return lineTo < text.length ? lineTo + 1 : lineTo
}

export function getBlockEnvironmentMarkerFixChanges(
  text: string,
  type: 'figure' | 'table',
  reservedIds: Iterable<string> = []
) {
  const prefix = type === 'figure' ? 'fig' : 'tbl'
  const changes: Array<{ from: number; to?: number; insert: string }> = [
    ...getTypedBlockMarkerIdChanges(text, type, reservedIds),
  ]
  const taggedRegions = findContentRegions(text).filter(
    region => region.type === type
  )
  const allocator = createComposerShortIdAllocator(
    [...reservedIds, ...taggedRegions.map(region => region.id)]
  )
  const envName = type === 'figure' ? 'figure\\*?' : 'table\\*?'

  for (const environment of findCompleteUncommentedLatexEnvironments(
    text,
    envName
  )) {
    const { from, to } = environment
    if (taggedRegions.some(region => region.from <= from && region.to >= to)) {
      continue
    }

    const previousLineStart = getLineStart(text, Math.max(0, from - 1))
    const previousLineEnd = from > 0 ? getLineEnd(text, previousLineStart) : 0
    const previousLine =
      from > 0 ? text.slice(previousLineStart, previousLineEnd) : ''
    const nextLineStart = to < text.length && text[to] === '\n' ? to + 1 : to
    const nextLineEnd = getLineEnd(text, nextLineStart)
    const nextLine =
      nextLineStart < text.length ? text.slice(nextLineStart, nextLineEnd) : ''

    const startMarker = parseBlockEnvironmentStartMarker(previousLine)
    const endMarker = parseBlockEnvironmentEndMarker(nextLine)
    if (startMarker?.type === type && endMarker?.type === type) {
      continue
    }

    const id = allocator.allocate(prefix)
    changes.push({
      from,
      insert: `${formatBlockEnvironmentStartMarker(id, type)}\n`,
    })
    changes.push({
      from: to,
      insert: `\n${formatBlockEnvironmentEndMarker(id, type)}`,
    })
  }

  changes.sort((left, right) => right.from - left.from)
  return changes
}

export { isContentEndMarker, isContentStartMarker, parseContentStartMarker }
