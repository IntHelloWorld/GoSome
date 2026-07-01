import { scanLines } from '../markers/composer-marker-lines'
import { findCompleteUncommentedLatexEnvironments } from './comments'
import {
  applyTextChanges,
  getLineDeletionRange,
  rangeContainsPosition,
  rangesOverlap,
  type SourceTextChange,
  type TextRange,
} from '../source/source-text-changes'

export const LATEX_LIST_ENVIRONMENT_PATTERN =
  '(?:itemize|enumerate|description)'

export function getLatexListEnvironmentRanges(text: string) {
  return findCompleteUncommentedLatexEnvironments(
    text,
    LATEX_LIST_ENVIRONMENT_PATTERN
  )
}

export function buildListEnvironmentBlankLineChanges(
  text: string,
  options: {
    changedRange?: TextRange
    protectedRanges?: TextRange[]
  } = {}
) {
  const listEnvironmentRanges = getLatexListEnvironmentRanges(text)
  if (listEnvironmentRanges.length === 0) return []

  const protectedRanges = options.protectedRanges ?? []
  const changes: SourceTextChange[] = []

  for (const line of scanLines(text)) {
    if (line.text.trim() !== '') {
      continue
    }

    if (
      !rangeContainsPosition(listEnvironmentRanges, line.from) ||
      rangeContainsPosition(protectedRanges, line.from)
    ) {
      continue
    }

    const deletionRange = getLineDeletionRange(text, line)
    if (
      options.changedRange &&
      !rangesOverlap(deletionRange, options.changedRange)
    ) {
      continue
    }

    changes.push({
      ...deletionRange,
      insert: '',
    })
  }

  return changes
}

export function normalizeListEnvironmentBlankLines(text: string) {
  return applyTextChanges(text, buildListEnvironmentBlankLineChanges(text))
}
