import {
  isBlockEnvironmentEndMarker,
  isContentEndMarker,
  isContentStartMarker,
  parseBlockEnvironmentEndMarker,
  parseBlockEnvironmentStartMarker,
  parseContentEndMarker,
  parseContentStartMarker,
  scanLines,
} from './composer-marker-lines'

interface ContentRegion {
  id: string
  from: number
  to: number
  type: 'paragraph' | 'figure' | 'table'
}

export function createBlockParagraphId() {
  return 'para1'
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

export { isContentEndMarker, isContentStartMarker, parseContentStartMarker }
