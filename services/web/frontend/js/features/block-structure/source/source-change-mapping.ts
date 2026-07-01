import type { SourceTextChange, TextRange } from './source-text-changes'

export function mapPositionThroughSourceChanges(
  position: number,
  text: string,
  changes: SourceTextChange[]
) {
  let delta = 0

  for (const change of [...changes].sort(
    (left, right) => left.from - right.from
  )) {
    const changeTo = change.to ?? change.from
    const insertedLength = change.insert.length
    const replacedLength = changeTo - change.from

    if (position < change.from) {
      break
    }

    if (position <= changeTo) {
      const keepAfterTypedBackslash =
        position === change.from &&
        changeTo === change.from &&
        text[change.from] === '\\'
      return (
        change.from +
        delta +
        insertedLength +
        (keepAfterTypedBackslash ? 1 : 0)
      )
    }

    delta += insertedLength - replacedLength
  }

  return position + delta
}

function mapBoundaryThroughSourceChanges(
  position: number,
  changes: SourceTextChange[],
  assoc: -1 | 1
) {
  let delta = 0

  for (const change of [...changes].sort(
    (left, right) => left.from - right.from
  )) {
    const changeTo = change.to ?? change.from
    const insertedLength = change.insert.length
    const replacedLength = changeTo - change.from

    if (position < change.from || (position === change.from && assoc < 0)) {
      break
    }

    if (position > changeTo || (position === changeTo && assoc > 0)) {
      delta += insertedLength - replacedLength
      continue
    }

    return change.from + delta + (assoc > 0 ? insertedLength : 0)
  }

  return position + delta
}

export function mapRangeThroughSourceChanges(
  range: TextRange,
  changes: SourceTextChange[]
) {
  return {
    from: mapBoundaryThroughSourceChanges(range.from, changes, -1),
    to: mapBoundaryThroughSourceChanges(range.to, changes, 1),
  }
}

export function applyAllocatedIdsToSourceChanges(
  changes: SourceTextChange[],
  allocatedIds: Record<string, string>
) {
  const entries = Object.entries(allocatedIds)
  if (entries.length === 0) {
    return changes
  }

  return changes.map(change => ({
    ...change,
    insert: entries.reduce(
      (insert, [placeholder, allocatedId]) =>
        insert.split(placeholder).join(allocatedId),
      change.insert
    ),
  }))
}
