export interface TextRange {
  from: number
  to: number
}

export interface SourceTextChange {
  from: number
  to?: number
  insert: string
}

export function applyTextChanges(text: string, changes: SourceTextChange[]) {
  return [...changes]
    .sort((left, right) => right.from - left.from)
    .reduce(
      (nextText, change) =>
        `${nextText.slice(0, change.from)}${change.insert}${nextText.slice(
          change.to ?? change.from
        )}`,
      text
    )
}

export function rangeContainsPosition(ranges: TextRange[], position: number) {
  return ranges.some(range => range.from <= position && position < range.to)
}

export function rangesOverlap(left: TextRange, right: TextRange) {
  return left.from < right.to && left.to > right.from
}

export function getLineDeletionRange(
  text: string,
  line: { from: number; to: number }
) {
  if (text[line.to] === '\n') {
    return { from: line.from, to: line.to + 1 }
  }

  if (line.from > 0 && text[line.from - 1] === '\n') {
    return { from: line.from - 1, to: line.to }
  }

  return { from: line.from, to: line.to }
}
