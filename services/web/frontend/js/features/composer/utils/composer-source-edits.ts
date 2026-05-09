import { EditorView } from '@codemirror/view'
import type { AnyOperation } from '../../../../../types/change'
import { composerGeneratedSourceAnnotation } from './composer-editor-annotations'

export interface ComposerSourcePatch {
  from: number
  to: number
  insert: string
}

function findMatchingDelimiter(
  source: string,
  startIndex: number,
  openChar: string,
  closeChar: string
) {
  let depth = 0
  for (let index = startIndex; index < source.length; index++) {
    const char = source[index]
    if (char === '\\') {
      index += 1
      continue
    }
    if (char === openChar) {
      depth += 1
      continue
    }
    if (char === closeChar) {
      depth -= 1
      if (depth === 0) {
        return index
      }
    }
  }
  return -1
}

export function findSectionTitleRange(source: string) {
  const commandMatch = source.match(
    /\\(?:part|chapter|section|subsection|subsubsection|paragraph|subparagraph)\s*\*?/
  )
  if (!commandMatch || commandMatch.index === undefined) {
    return null
  }

  let index = commandMatch.index + commandMatch[0].length

  while (index < source.length) {
    const char = source[index]

    if (char === '%') {
      const commentEnd = source.indexOf('\n', index)
      index = commentEnd === -1 ? source.length : commentEnd + 1
      continue
    }

    if (!/\s/.test(char)) {
      break
    }

    index += 1
  }

  if (source[index] === '[') {
    const optionalEnd = findMatchingDelimiter(source, index, '[', ']')
    if (optionalEnd === -1) {
      throw new Error('Unable to parse the section optional argument.')
    }
    index = optionalEnd + 1
  }

  while (index < source.length) {
    const char = source[index]

    if (char === '%') {
      const commentEnd = source.indexOf('\n', index)
      index = commentEnd === -1 ? source.length : commentEnd + 1
      continue
    }

    if (!/\s/.test(char)) {
      break
    }

    index += 1
  }

  if (source[index] !== '{') {
    return null
  }

  const titleEnd = findMatchingDelimiter(source, index, '{', '}')
  if (titleEnd === -1) {
    throw new Error('Unable to parse the section title in source.')
  }

  return {
    from: index + 1,
    to: titleEnd,
  }
}

export function replaceCaptionText(source: string, nextCaption: string) {
  const captionIndex = source.search(/\\caption\s*\*?/)
  if (captionIndex === -1) {
    throw new Error('Unable to locate the caption command in source.')
  }

  let index = captionIndex
  while (
    index < source.length &&
    source[index] !== '{' &&
    source[index] !== '['
  ) {
    index += 1
  }

  if (source[index] === '[') {
    const optionalEnd = findMatchingDelimiter(source, index, '[', ']')
    if (optionalEnd === -1) {
      throw new Error('Unable to parse the caption optional argument.')
    }
    index = optionalEnd + 1
  }

  while (index < source.length && source[index] !== '{') {
    index += 1
  }

  if (source[index] !== '{') {
    throw new Error('Unable to locate the caption text argument.')
  }

  const argumentEnd = findMatchingDelimiter(source, index, '{', '}')
  if (argumentEnd === -1) {
    throw new Error('Unable to parse the caption text argument.')
  }

  return `${source.slice(0, index + 1)}${nextCaption}${source.slice(argumentEnd)}`
}

export function dispatchSourceChange(
  activeView: EditorView,
  from: number,
  to: number,
  replacement: string
) {
  activeView.dispatch({
    annotations: composerGeneratedSourceAnnotation.of(true),
    changes: {
      from,
      to,
      insert: replacement,
    },
  })

  const appliedSource = activeView.state.doc.sliceString(
    from,
    from + replacement.length
  )

  if (appliedSource !== replacement) {
    throw new Error('Failed to apply the source update to the active document.')
  }
}

export function buildMinimalTextReplacementPatch(
  currentText: string,
  nextText: string
): ComposerSourcePatch | null {
  if (currentText === nextText) {
    return null
  }

  let prefixLength = 0
  const maxPrefixLength = Math.min(currentText.length, nextText.length)
  while (
    prefixLength < maxPrefixLength &&
    currentText[prefixLength] === nextText[prefixLength]
  ) {
    prefixLength += 1
  }

  let suffixLength = 0
  const maxSuffixLength = Math.min(
    currentText.length - prefixLength,
    nextText.length - prefixLength
  )
  while (
    suffixLength < maxSuffixLength &&
    currentText[currentText.length - suffixLength - 1] ===
      nextText[nextText.length - suffixLength - 1]
  ) {
    suffixLength += 1
  }

  return {
    from: prefixLength,
    to: currentText.length - suffixLength,
    insert: nextText.slice(prefixLength, nextText.length - suffixLength),
  }
}

export function buildReplaceOp(oldText: string, nextText: string): AnyOperation[] {
  const patch = buildMinimalTextReplacementPatch(oldText, nextText)

  if (!patch) {
    return []
  }

  const ops: AnyOperation[] = []
  const deletedText = oldText.slice(patch.from, patch.to)

  if (deletedText) {
    ops.push({ p: patch.from, d: deletedText })
  }
  if (patch.insert) {
    ops.push({ p: patch.from, i: patch.insert })
  }

  return ops
}

export function dispatchDocumentTextReplacement(
  activeView: EditorView,
  replacement: string
) {
  const currentText = activeView.state.doc.toString()
  const patch = buildMinimalTextReplacementPatch(currentText, replacement)

  if (!patch) {
    return
  }

  dispatchSourceChange(activeView, patch.from, patch.to, patch.insert)

  if (activeView.state.doc.toString() !== replacement) {
    throw new Error('Failed to apply the source update to the active document.')
  }
}

export function dispatchFullDocumentChange(
  activeView: EditorView,
  replacement: string
) {
  dispatchDocumentTextReplacement(activeView, replacement)
}

function hasMeaningfulContent(text: string) {
  return /\S/.test(text)
}

function buildInterBlockGap(beforeText: string, afterText: string) {
  const requiredGap = 3
  if (!hasMeaningfulContent(beforeText) || !hasMeaningfulContent(afterText)) {
    return ''
  }

  return '\n'.repeat(requiredGap)
}

function buildMovedBlockInsertText(
  beforeText: string,
  afterText: string,
  movedSource: string
) {
  const normalizedSource = movedSource.replace(/^\n+|\n+$/g, '')
  if (!normalizedSource) {
    throw new Error('Unable to move an empty block in source.')
  }

  const prefix = hasMeaningfulContent(beforeText) ? '\n\n\n' : ''
  const suffix = hasMeaningfulContent(afterText) ? '\n\n\n' : ''

  return `${prefix}${normalizedSource}${suffix}`
}

function expandRangeToAdjacentNewlines(
  docText: string,
  range: { from: number; to: number }
) {
  let from = range.from
  let to = range.to

  while (from > 0 && docText[from - 1] === '\n') {
    from -= 1
  }

  while (to < docText.length && docText[to] === '\n') {
    to += 1
  }

  return { from, to }
}

function expandInsertionPointToAdjacentNewlines(docText: string, insertAt: number) {
  let from = insertAt
  let to = insertAt

  while (from > 0 && docText[from - 1] === '\n') {
    from -= 1
  }

  while (to < docText.length && docText[to] === '\n') {
    to += 1
  }

  return { from, to }
}

export function removeSourceRange(
  docText: string,
  moveRange: { from: number; to: number }
) {
  const expandedMoveRange = expandRangeToAdjacentNewlines(docText, moveRange)
  const movedSource = docText.slice(expandedMoveRange.from, expandedMoveRange.to)

  if (!movedSource.trim()) {
    throw new Error('Unable to move an empty block in source.')
  }

  const collapsedGapText = buildInterBlockGap(
    docText.slice(0, expandedMoveRange.from),
    docText.slice(expandedMoveRange.to)
  )

  return {
    movedSource,
    removedRange: expandedMoveRange,
    nextDocText:
      docText.slice(0, expandedMoveRange.from) +
      collapsedGapText +
      docText.slice(expandedMoveRange.to),
    insertedGapLength: collapsedGapText.length,
  }
}

export function insertSourceRange(
  docText: string,
  insertAt: number,
  movedSource: string
) {
  const insertionRange = expandInsertionPointToAdjacentNewlines(docText, insertAt)
  const insertText = buildMovedBlockInsertText(
    docText.slice(0, insertionRange.from),
    docText.slice(insertionRange.to),
    movedSource
  )

  return (
    docText.slice(0, insertionRange.from) +
    insertText +
    docText.slice(insertionRange.to)
  )
}

export function moveSourceRangeInDocument(
  docText: string,
  moveRange: { from: number; to: number },
  insertAt: number
) {
  const removal = removeSourceRange(docText, moveRange)
  const adjustedInsertAt =
    insertAt > removal.removedRange.from
      ? insertAt -
        (removal.removedRange.to - removal.removedRange.from) +
        removal.insertedGapLength
      : insertAt

  return insertSourceRange(
    removal.nextDocText,
    adjustedInsertAt,
    removal.movedSource
  )
}
