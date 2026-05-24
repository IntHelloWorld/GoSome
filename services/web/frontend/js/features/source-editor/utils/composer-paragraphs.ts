import { EditorSelection, EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import {
  formatContentEndMarker,
  formatContentStartMarker,
  parseBlockEnvironmentEndMarker,
  parseBlockEnvironmentStartMarker,
  parseContentEndMarker,
  parseContentStartMarker,
} from '@/features/block-structure/utils/composer-marker-lines'
import { composerGeneratedSourceAnnotation } from '@/features/composer/utils/composer-editor-annotations'

export interface ComposerParagraphBlock {
  id: string
  markerStartFrom: number
  markerStartTo: number
  markerEndFrom: number
  markerEndTo: number
  contentFrom: number
  contentTo: number
  deleteFrom: number
  deleteTo: number
}

export function createComposerParagraphId(state?: EditorState) {
  const usedNumbers = new Set<number>()
  if (state) {
    for (const paragraph of getComposerParagraphBlocks(state)) {
      const match = paragraph.id.match(/^para([1-9][0-9]*)$/)
      if (match) {
        usedNumbers.add(Number(match[1]))
      }
    }
  }

  let nextNumber = 1
  while (usedNumbers.has(nextNumber)) {
    nextNumber += 1
  }
  return `para${nextNumber}`
}

function getProtectedLineEnd(state: EditorState, lineTo: number) {
  return lineTo < state.doc.length ? lineTo + 1 : lineTo
}

function parseComposerBlockStartMarker(lineText: string) {
  return (
    parseContentStartMarker(lineText) ??
    parseBlockEnvironmentStartMarker(lineText)
  )
}

function parseComposerBlockEndMarker(lineText: string) {
  return (
    parseContentEndMarker(lineText) ?? parseBlockEnvironmentEndMarker(lineText)
  )
}

export function getComposerParagraphBlocks(
  state: EditorState
): ComposerParagraphBlock[] {
  const paragraphs: ComposerParagraphBlock[] = []
  let currentStart:
    | {
        id: string
        markerStartFrom: number
        markerStartTo: number
      }
    | null = null

  for (let lineNumber = 1; lineNumber <= state.doc.lines; lineNumber++) {
    const line = state.doc.line(lineNumber)
    const startMarker = parseComposerBlockStartMarker(line.text)

    if (startMarker) {
      currentStart = {
        id: startMarker.id,
        markerStartFrom: line.from,
        markerStartTo: getProtectedLineEnd(state, line.to),
      }
      continue
    }

    const endMarker = parseComposerBlockEndMarker(line.text)
    if (!currentStart || !endMarker || endMarker.id !== currentStart.id) {
      continue
    }

    const markerEndFrom = line.from
    const markerEndTo = getProtectedLineEnd(state, line.to)
    const contentFrom = currentStart.markerStartTo
    const contentTo = line.from > contentFrom ? line.from - 1 : contentFrom

    paragraphs.push({
      id: currentStart.id,
      markerStartFrom: currentStart.markerStartFrom,
      markerStartTo: currentStart.markerStartTo,
      markerEndFrom,
      markerEndTo,
      contentFrom,
      contentTo,
      deleteFrom: currentStart.markerStartFrom,
      deleteTo: markerEndTo,
    })

    currentStart = null
  }

  return paragraphs
}

function getLineIndent(lineText: string) {
  return lineText.match(/^\s*/)?.[0] ?? ''
}

function selectionIntersectsComposerParagraph(
  state: EditorState,
  from: number,
  to: number
) {
  return getComposerParagraphBlocks(state).some(
    paragraph => from < paragraph.deleteTo && to > paragraph.deleteFrom
  )
}

function getSelectionBlockRange(state: EditorState) {
  const { main } = state.selection
  if (main.empty) {
    return null
  }

  let startLine = state.doc.lineAt(main.from)
  const endPos = Math.max(main.from, main.to - 1)
  let endLine = state.doc.lineAt(endPos)

  while (startLine.number > 1) {
    const previousLine = state.doc.line(startLine.number - 1)
    if (previousLine.text.trim() === '') {
      break
    }
    startLine = previousLine
  }

  while (endLine.number < state.doc.lines) {
    const nextLine = state.doc.line(endLine.number + 1)
    if (nextLine.text.trim() === '') {
      break
    }
    endLine = nextLine
  }

  return {
    from: startLine.from,
    to: endLine.to,
    indent: getLineIndent(startLine.text),
  }
}

export function convertSelectionToComposerParagraph(view: EditorView) {
  const blockRange = getSelectionBlockRange(view.state)
  if (!blockRange) {
    return false
  }

  if (
    selectionIntersectsComposerParagraph(
      view.state,
      blockRange.from,
      blockRange.to
    )
  ) {
    return false
  }

  const selectedText = view.state.doc.sliceString(blockRange.from, blockRange.to)
  if (!selectedText.trim()) {
    return false
  }

  const id = createComposerParagraphId(view.state)
  const startLine = `${blockRange.indent}${formatContentStartMarker(id)}`
  const endLine = `${blockRange.indent}${formatContentEndMarker(id)}`
  const insert = `${startLine}\n${selectedText}\n${endLine}`
  const contentFrom = blockRange.from + startLine.length + 1
  const contentTo = contentFrom + selectedText.length

  view.dispatch({
    changes: {
      from: blockRange.from,
      to: blockRange.to,
      insert,
    },
    annotations: composerGeneratedSourceAnnotation.of(true),
    selection: EditorSelection.range(contentFrom, contentTo),
    scrollIntoView: true,
  })

  return true
}

function getNewParagraphInsertion(state: EditorState) {
  const { main } = state.selection
  const containingParagraph = getComposerParagraphBlocks(state).find(
    paragraph =>
      main.head >= paragraph.deleteFrom && main.head <= paragraph.deleteTo
  )

  if (containingParagraph) {
    return {
      pos: containingParagraph.deleteTo,
      prefix:
        containingParagraph.deleteTo > 0 &&
        state.doc.sliceString(
          containingParagraph.deleteTo - 1,
          containingParagraph.deleteTo
        ) !== '\n'
          ? '\n'
          : '',
      indent: '',
      suffix: '',
    }
  }

  const line = state.doc.lineAt(main.head)
  if (line.length === 0) {
    return {
      pos: line.from,
      prefix: '',
      indent: getLineIndent(line.text),
      suffix: line.from < state.doc.length ? '\n' : '',
    }
  }

  if (line.to === state.doc.length) {
    return {
      pos: line.to,
      prefix: '\n',
      indent: getLineIndent(line.text),
      suffix: '',
    }
  }

  return {
    pos: line.to + 1,
    prefix: '',
    indent: getLineIndent(line.text),
    suffix: '\n',
  }
}

function getInsertionAffixes(
  state: EditorState,
  pos: number,
  defaultIndent = ''
) {
  const line = state.doc.lineAt(Math.min(pos, state.doc.length))
  const indent = line.length === 0 ? defaultIndent : getLineIndent(line.text)
  const textBefore = state.doc.sliceString(Math.max(0, pos - 2), pos)
  const textAfter = state.doc.sliceString(pos, Math.min(state.doc.length, pos + 2))

  return {
    indent,
    prefix:
      pos === 0
        ? ''
        : textBefore.endsWith('\n\n')
          ? ''
          : textBefore.endsWith('\n')
            ? '\n'
            : '\n\n',
    suffix:
      pos >= state.doc.length
        ? ''
        : textAfter.startsWith('\n\n')
          ? ''
          : textAfter.startsWith('\n')
            ? '\n'
            : '\n\n',
  }
}

export function insertComposerParagraphRelativeToSource(
  view: EditorView,
  params: {
    anchorParagraphId?: string
    anchorFrom: number
    anchorTo: number
    position: 'above' | 'below'
  }
) {
  const composerParagraph = params.anchorParagraphId
    ? getComposerParagraphBlocks(view.state).find(
        paragraph => paragraph.id === params.anchorParagraphId
      )
    : null

  const pos =
    params.position === 'above'
      ? composerParagraph?.deleteFrom ?? params.anchorFrom
      : composerParagraph?.deleteTo ?? params.anchorTo

  const affixes = getInsertionAffixes(view.state, pos)
  const id = createComposerParagraphId(view.state)
  const startLine = `${affixes.indent}${formatContentStartMarker(id)}`
  const endLine = `${affixes.indent}${formatContentEndMarker(id)}`
  const insert = `${affixes.prefix}${startLine}\n\n${endLine}${affixes.suffix}`
  const contentPos = pos + affixes.prefix.length + startLine.length + 1

  view.dispatch({
    changes: {
      from: pos,
      to: pos,
      insert,
    },
    annotations: composerGeneratedSourceAnnotation.of(true),
    selection: EditorSelection.cursor(contentPos),
    scrollIntoView: true,
  })

  return {
    id,
    from: contentPos,
    to: contentPos,
  }
}

export function insertComposerParagraph(view: EditorView) {
  const insertion = getNewParagraphInsertion(view.state)
  const id = createComposerParagraphId(view.state)
  const startLine = `${insertion.indent}${formatContentStartMarker(id)}`
  const endLine = `${insertion.indent}${formatContentEndMarker(id)}`
  const insert = `${insertion.prefix}${startLine}\n\n${endLine}${insertion.suffix}`
  const contentPos =
    insertion.pos + insertion.prefix.length + startLine.length + 1

  view.dispatch({
    changes: {
      from: insertion.pos,
      to: insertion.pos,
      insert,
    },
    annotations: composerGeneratedSourceAnnotation.of(true),
    selection: EditorSelection.cursor(contentPos),
    scrollIntoView: true,
  })

  return true
}
