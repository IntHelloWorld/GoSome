import { useCallback } from 'react'
import { EditorView } from '@codemirror/view'
import { useEditorManagerContext } from '@/features/ide-react/context/editor-manager-context'
import { useEditorOpenDocContext } from '@/features/ide-react/context/editor-open-doc-context'
import { useProjectBlocks } from '../context/project-blocks-context'
import type { ComposerBlock, ComposerDocument } from '../types/composer'
import { composerGeneratedSourceAnnotation } from '../utils/composer-editor-annotations'
import { useEffect, useRef } from 'react'
import {
  extractSectionsFromTree,
  parseLatex,
} from '@/features/block-structure'

export type ComposerSourceMutation =
  | { type: 'rename-section'; nextTitle: string }
  | { type: 'update-caption'; nextCaption: string }
  | {
      type: 'move-block'
      targetBlock: ComposerBlock
      placement: 'before' | 'after'
    }
  | { type: 'delete-block' }

interface ComposerMutationResult {
  deletedRange?: {
    docId: string
    from: number
    to: number
  }
}

function sleep(ms: number) {
  return new Promise(resolve => window.setTimeout(resolve, ms))
}

const SOURCE_DOC_READY_TIMEOUT_MS = 5000

function getPrimarySourceLink(block: ComposerBlock) {
  return block.sourceLinks[0] ?? null
}

function getBlockSourceRange(block: ComposerBlock) {
  if (
    block.type === 'file' &&
    block.hostDocId &&
    block.includeCommandFrom !== undefined &&
    block.includeCommandTo !== undefined
  ) {
    return {
      docId: block.hostDocId,
      from: block.includeCommandFrom,
      to: block.includeCommandTo,
    }
  }

  const link = getPrimarySourceLink(block)
  if (!link || link.from === undefined || link.to === undefined) {
    return null
  }
  return {
    docId: link.docId,
    from: link.from,
    to: link.to,
  }
}

async function waitForDocInView(
  getAttachedDocument: () => {
    docId: string | null
    viewReady: boolean
  },
  expectedDocId: string,
  timeoutMs = SOURCE_DOC_READY_TIMEOUT_MS
) {
  const startedAt = Date.now()
  while (true) {
    const attachedDocument = getAttachedDocument()

    if (attachedDocument.docId === expectedDocId && attachedDocument.viewReady) {
      break
    }

    if (Date.now() - startedAt > timeoutMs) {
      throw new Error('Timed out while loading the source document.')
    }
    await sleep(25)
  }

  await sleep(0)
}

const CONTENT_START_MARKER =
  /^\s*%\s*@content-start\s+wf:id=[A-Za-z0-9_-]+\s*$/
const CONTENT_END_MARKER = /^\s*%\s*@content-end\s*$/

function getLineStart(text: string, index: number) {
  return text.lastIndexOf('\n', Math.max(0, index - 1)) + 1
}

function getLineEnd(text: string, index: number) {
  const nextLineBreak = text.indexOf('\n', index)
  return nextLineBreak === -1 ? text.length : nextLineBreak
}

function expandParagraphMarkerDeletionRange(
  docText: string,
  from: number,
  to: number
) {
  const markerLineEnd = Math.max(0, from - 1)
  const markerLineStart = getLineStart(docText, markerLineEnd)
  const markerLine = docText.slice(markerLineStart, markerLineEnd)

  const endMarkerLineStart = Math.min(docText.length, to + 1)
  const endMarkerLineEnd = getLineEnd(docText, endMarkerLineStart)
  const endMarkerLine = docText.slice(endMarkerLineStart, endMarkerLineEnd)

  if (
    !CONTENT_START_MARKER.test(markerLine) ||
    !CONTENT_END_MARKER.test(endMarkerLine)
  ) {
    return null
  }

  let deleteFrom = markerLineStart
  let deleteTo = endMarkerLineEnd

  if (docText[deleteTo] === '\n') {
    deleteTo += 1
  }

  return {
    from: deleteFrom,
    to: deleteTo,
  }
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

function findSectionTitleRange(source: string) {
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

function replaceCaptionText(source: string, nextCaption: string) {
  const captionIndex = source.search(/\\caption\s*\*?/)
  if (captionIndex === -1) {
    throw new Error('Unable to locate the caption command in source.')
  }

  let index = captionIndex
  while (index < source.length && source[index] !== '{' && source[index] !== '[') {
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

function findSectionDeletionRange(
  docText: string,
  block: ComposerBlock,
  fallbackRange: {
    docId: string
    from: number
    to: number
  }
) {
  if (block.type !== 'section' && block.type !== 'subsection') {
    return fallbackRange
  }

  const sections = extractSectionsFromTree(docText, parseLatex(docText))
  if (sections.length === 0) {
    return fallbackRange
  }

  const sourceEntityId =
    block.sourceLinks[0]?.sourceEntityId ?? block.sourceEntityId

  const currentSection =
    (sourceEntityId
      ? sections.find(section => section.id === sourceEntityId)
      : null) ??
    sections.find(
      section =>
        section.from === fallbackRange.from &&
        section.level === block.sectionLevel
    ) ??
    sections.find(
      section =>
        section.from >= fallbackRange.from &&
        section.level === block.sectionLevel &&
        section.title === block.title
    ) ??
    sections.find(
      section =>
        section.from <= fallbackRange.from &&
        section.level === block.sectionLevel &&
        section.title === block.title
    )

  const currentFrom = currentSection?.from ?? fallbackRange.from
  const currentLevel = currentSection?.level ?? block.sectionLevel

  if (currentLevel === undefined) {
    return fallbackRange
  }

  const nextSection = sections.find(
    section => section.from > currentFrom && section.level <= currentLevel
  )

  return {
    docId: fallbackRange.docId,
    from: currentFrom,
    to: nextSection?.from ?? docText.length,
  }
}

function dispatchSourceChange(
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

function buildMovedBlockInsertText(beforeText: string, afterText: string, movedSource: string) {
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

function dispatchBlockMove(
  activeView: EditorView,
  moveRange: { from: number; to: number },
  insertAt: number
) {
  const docText = activeView.state.doc.toString()
  const expandedMoveRange = expandRangeToAdjacentNewlines(docText, moveRange)
  const movedSource = docText.slice(expandedMoveRange.from, expandedMoveRange.to)

  if (!movedSource) {
    throw new Error('Unable to move an empty block in source.')
  }

  const collapsedGapText = buildInterBlockGap(
    docText.slice(0, expandedMoveRange.from),
    docText.slice(expandedMoveRange.to)
  )
  const docAfterRemoval =
    docText.slice(0, expandedMoveRange.from) +
    collapsedGapText +
    docText.slice(expandedMoveRange.to)

  const adjustedInsertAt =
    insertAt > expandedMoveRange.from
      ? insertAt - (expandedMoveRange.to - expandedMoveRange.from) + collapsedGapText.length
      : insertAt

  const insertionRange = expandInsertionPointToAdjacentNewlines(
    docAfterRemoval,
    adjustedInsertAt
  )
  const insertText = buildMovedBlockInsertText(
    docAfterRemoval.slice(0, insertionRange.from),
    docAfterRemoval.slice(insertionRange.to),
    movedSource
  )

  const finalDocText =
    docAfterRemoval.slice(0, insertionRange.from) +
    insertText +
    docAfterRemoval.slice(insertionRange.to)

  activeView.dispatch({
    annotations: composerGeneratedSourceAnnotation.of(true),
    changes: {
      from: 0,
      to: docText.length,
      insert: finalDocText,
    },
  })
}

function getLineMoveRange(
  docText: string,
  range: { from: number; to: number }
) {
  const lineStart = getLineStart(docText, range.from)
  let lineEnd = getLineEnd(docText, range.to)
  if (lineEnd < docText.length && docText[lineEnd] === '\n') {
    lineEnd += 1
  }

  return {
    from: lineStart,
    to: lineEnd,
  }
}

function dispatchFileIncludeMove(
  activeView: EditorView,
  moveRange: { from: number; to: number },
  insertAt: number
) {
  const docText = activeView.state.doc.toString()
  const lineMoveRange = getLineMoveRange(docText, moveRange)
  const movedLine = docText.slice(lineMoveRange.from, lineMoveRange.to)

  if (!movedLine.trim()) {
    throw new Error('Unable to move an empty include line in source.')
  }

  const docAfterRemoval =
    docText.slice(0, lineMoveRange.from) + docText.slice(lineMoveRange.to)

  const adjustedInsertAt =
    insertAt > lineMoveRange.from
      ? insertAt - (lineMoveRange.to - lineMoveRange.from)
      : insertAt

  const finalDocText =
    docAfterRemoval.slice(0, adjustedInsertAt) +
    movedLine +
    docAfterRemoval.slice(adjustedInsertAt)

  activeView.dispatch({
    annotations: composerGeneratedSourceAnnotation.of(true),
    changes: {
      from: 0,
      to: docText.length,
      insert: finalDocText,
    },
  })
}

function getExpandedBlockRange(docText: string, block: ComposerBlock) {
  const sourceRange = getBlockSourceRange(block)
  if (!sourceRange) {
    return null
  }

  if (block.type === 'paragraph' || block.type === 'figure' || block.type === 'table') {
    const markerRange = expandParagraphMarkerDeletionRange(
      docText,
      sourceRange.from,
      sourceRange.to
    )

    if (markerRange) {
      return {
        docId: sourceRange.docId,
        from: markerRange.from,
        to: markerRange.to,
      }
    }
  }

  if (block.type === 'section' || block.type === 'subsection') {
    return findSectionDeletionRange(docText, block, sourceRange)
  }

  return sourceRange
}

function getFileHostDocId(block: ComposerBlock | null | undefined) {
  if (!block || block.type !== 'file') {
    return null
  }

  return block.hostDocId ?? block.sourceLinks[0]?.docId ?? null
}

function getFileMoveInsertionPoint(
  docText: string,
  block: ComposerBlock,
  targetBlock: ComposerBlock,
  placement: 'before' | 'after'
) {
  const blockRange = getBlockSourceRange(block)
  const blockHostDocId = getFileHostDocId(block)
  if (
    block.type !== 'file' ||
    targetBlock.type !== 'file' ||
    !blockRange ||
    !blockHostDocId
  ) {
    return null
  }

  const targetRange = getBlockSourceRange(targetBlock)
  if (!targetRange || targetRange.docId !== blockHostDocId) {
    return null
  }

  const targetLineRange = getLineMoveRange(docText, targetRange)

  return {
    docId: targetRange.docId,
    insertAt:
      placement === 'before' ? targetLineRange.from : targetLineRange.to,
  }
}

export function useComposerSourceSync(document: ComposerDocument | null) {
  const { openDocWithId } = useEditorManagerContext()
  const { currentDocument } = useEditorOpenDocContext()
  const { deleteSummaryInDoc } = useProjectBlocks()
  const currentDocumentRef = useRef(currentDocument)

  useEffect(() => {
    currentDocumentRef.current = currentDocument
  }, [currentDocument])

  const ensureDocReady = useCallback(
    async (docId: string, offset?: number) => {
      const activeDocument = currentDocumentRef.current
      const isExpectedDocAttached =
        activeDocument?.doc_id === docId && Boolean(activeDocument?.cm6?.view)

      if (!isExpectedDocAttached) {
        await openDocWithId(docId, {
          gotoOffset: offset ?? 0,
        })
      }
      await waitForDocInView(
        () => {
          const activeDocument = currentDocumentRef.current
          return {
            docId: activeDocument?.doc_id ?? null,
            viewReady: Boolean(activeDocument?.cm6?.view),
          }
        },
        docId
      )

      const activeView = currentDocumentRef.current?.cm6?.view
      if (!activeView) {
        throw new Error('The source document is not attached to the active editor yet.')
      }
    },
    [openDocWithId]
  )

  const applyMutation = useCallback(
    async (
      block: ComposerBlock,
      mutation: ComposerSourceMutation
    ): Promise<ComposerMutationResult> => {
      const range = getBlockSourceRange(block)
      if (!range) {
        throw new Error('This block has no source range to update.')
      }

      await ensureDocReady(range.docId, range.from)
      const activeView = currentDocumentRef.current?.cm6?.view

      if (!activeView) {
        throw new Error('The source document is not attached to the active editor.')
      }

      if (mutation.type === 'rename-section') {
        if (block.type !== 'section' && block.type !== 'subsection') {
          throw new Error('This block cannot be renamed in source yet.')
        }

        const currentSource = activeView.state.doc.sliceString(range.from, range.to)
        const titleRange = findSectionTitleRange(currentSource)

        if (!titleRange) {
          throw new Error('Unable to locate the section title in source.')
        }

        dispatchSourceChange(
          activeView,
          range.from + titleRange.from,
          range.from + titleRange.to,
          mutation.nextTitle
        )
        return {}
      }

      if (mutation.type === 'update-caption') {
        if (block.type !== 'figure' && block.type !== 'table') {
          throw new Error('Only figure and table captions can be updated right now.')
        }

        const currentSource = activeView.state.doc.sliceString(range.from, range.to)
        const replacement = replaceCaptionText(currentSource, mutation.nextCaption)

        dispatchSourceChange(activeView, range.from, range.to, replacement)
        return {}
      }

      if (mutation.type === 'move-block') {
        const { targetBlock, placement } = mutation

        if (block.id === targetBlock.id) {
          return {}
        }

        if (
          (block.type !== 'file' || targetBlock.type !== 'file') &&
          (!block.parentId || block.parentId !== targetBlock.parentId)
        ) {
          throw new Error('Composer can only move blocks within the same parent.')
        }

        const docText = activeView.state.doc.toString()
        const fileInsertionPoint =
          document &&
          block.type === 'file' &&
          targetBlock.type === 'file'
            ? getFileMoveInsertionPoint(docText, block, targetBlock, placement)
            : null
        const targetRange = getBlockSourceRange(targetBlock)

        if (
          !fileInsertionPoint &&
          (!targetRange || targetRange.docId !== range.docId)
        ) {
          throw new Error('Composer can only move blocks within the same source document.')
        }

        const dragRange = getExpandedBlockRange(docText, block)
        const expandedTargetRange = fileInsertionPoint
          ? null
          : getExpandedBlockRange(docText, targetBlock)

        if (!dragRange || (!expandedTargetRange && !fileInsertionPoint)) {
          throw new Error('Unable to determine block ranges for source reordering.')
        }

        if (
          expandedTargetRange &&
          dragRange.from === expandedTargetRange.from &&
          dragRange.to === expandedTargetRange.to
        ) {
          return {}
        }

        const insertAt = fileInsertionPoint
          ? fileInsertionPoint.insertAt
          : placement === 'before'
            ? expandedTargetRange!.from
            : expandedTargetRange!.to

        if (insertAt >= dragRange.from && insertAt <= dragRange.to) {
          return {}
        }

        if (block.type === 'file' && targetBlock.type === 'file') {
          dispatchFileIncludeMove(activeView, dragRange, insertAt)
        } else {
          dispatchBlockMove(activeView, dragRange, insertAt)
        }
        return {}
      }

      if (!document) {
        throw new Error('Composer document is not ready.')
      }

      if (block.type === 'document') {
        throw new Error('The root composer document cannot be deleted.')
      }

      const docText = activeView.state.doc.toString()
      const markerDeletionRange =
        block.type === 'paragraph'
          ? expandParagraphMarkerDeletionRange(docText, range.from, range.to)
          : null
      const baseDeletionRange = {
        docId: range.docId,
        from: range.from,
        to: range.to,
      }
      const deletionRange =
        markerDeletionRange
          ? {
              ...baseDeletionRange,
              ...markerDeletionRange,
            }
          : findSectionDeletionRange(docText, block, baseDeletionRange)

      const sourceEntityId = getPrimarySourceLink(block)?.sourceEntityId
      if (sourceEntityId) {
        try {
          await deleteSummaryInDoc(range.docId, sourceEntityId)
        } catch (error) {
          console.error('[ComposerSourceSync] Failed to delete summary:', error)
        }
      }

      dispatchSourceChange(activeView, deletionRange.from, deletionRange.to, '')
      return {
        deletedRange: deletionRange,
      }
    },
    [deleteSummaryInDoc, document, ensureDocReady]
  )

  return {
    applyMutation,
  }
}
