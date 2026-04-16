import { useCallback } from 'react'
import { EditorView } from '@codemirror/view'
import { useCodeMirrorViewContext } from '@/features/source-editor/components/codemirror-context'
import { useEditorManagerContext } from '@/features/ide-react/context/editor-manager-context'
import { useEditorOpenDocContext } from '@/features/ide-react/context/editor-open-doc-context'
import { useProjectBlocks } from '../context/project-blocks-context'
import type { ComposerBlock, ComposerDocument } from '../types/composer'
import { composerGeneratedSourceAnnotation } from '../utils/composer-editor-annotations'
import { useEffect, useRef } from 'react'
import {
  extractSectionsFromTree,
  parseLatex,
} from '@/features/schema-panel/hooks/use-paragraph-extraction'

export type ComposerSourceMutation =
  | { type: 'rename-section'; nextTitle: string }
  | { type: 'update-caption'; nextCaption: string }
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
  getCurrentDocumentId: () => string | null,
  getAttachedDocument: () => {
    docId: string | null
    value: string | null
    attachedToView: boolean
  },
  getViewText: () => string,
  expectedDocId: string,
  timeoutMs = SOURCE_DOC_READY_TIMEOUT_MS
) {
  const startedAt = Date.now()
  while (true) {
    const currentDocId = getCurrentDocumentId()
    const attachedDocument = getAttachedDocument()

    if (
      currentDocId === expectedDocId &&
      attachedDocument.docId === expectedDocId &&
      attachedDocument.attachedToView &&
      attachedDocument.value !== null &&
      getViewText() === attachedDocument.value
    ) {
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

  const currentSection =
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

export function useComposerSourceSync(document: ComposerDocument | null) {
  const view = useCodeMirrorViewContext()
  const { openDocWithId, getCurrentDocumentId } = useEditorManagerContext()
  const { currentDocument, currentDocumentId } = useEditorOpenDocContext()
  const { deleteSummaryInDoc } = useProjectBlocks()
  const currentDocumentRef = useRef(currentDocument)
  const currentDocumentIdRef = useRef(currentDocumentId)

  useEffect(() => {
    currentDocumentRef.current = currentDocument
  }, [currentDocument])

  useEffect(() => {
    currentDocumentIdRef.current = currentDocumentId
  }, [currentDocumentId])

  const ensureDocReady = useCallback(
    async (docId: string, offset?: number) => {
      if (currentDocumentIdRef.current !== docId) {
        await openDocWithId(docId, {
          keepCurrentView: true,
          gotoOffset: offset ?? 0,
        })
      }
      await waitForDocInView(
        getCurrentDocumentId,
        () => {
          const activeDocument = currentDocumentRef.current
          return {
            docId: activeDocument?.doc_id ?? null,
            value: activeDocument?.getSnapshot() ?? null,
            attachedToView: activeDocument?.cm6?.view === view,
          }
        },
        () => view.state.doc.toString(),
        docId
      )

      const activeView = currentDocumentRef.current?.cm6?.view
      if (!activeView || activeView !== view) {
        throw new Error('The source document is not attached to the active editor yet.')
      }
    },
    [getCurrentDocumentId, openDocWithId, view]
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

      if (!activeView || activeView !== view) {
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
    [deleteSummaryInDoc, document, ensureDocReady, view]
  )

  return {
    applyMutation,
  }
}
