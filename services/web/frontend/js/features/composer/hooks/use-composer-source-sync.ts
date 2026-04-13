import { useCallback } from 'react'
import { useCodeMirrorViewContext } from '@/features/source-editor/components/codemirror-context'
import { useEditorManagerContext } from '@/features/ide-react/context/editor-manager-context'
import { useProjectBlocks } from '../context/project-blocks-context'
import type { ComposerBlock, ComposerDocument } from '../types/composer'

export type ComposerSourceMutation =
  | { type: 'rename-section'; nextTitle: string }
  | { type: 'update-caption'; nextCaption: string }
  | { type: 'delete-block' }

function sleep(ms: number) {
  return new Promise(resolve => window.setTimeout(resolve, ms))
}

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
  expectedDocId: string,
  timeoutMs = 1500
) {
  const startedAt = Date.now()
  while (getCurrentDocumentId() !== expectedDocId) {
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

function replaceSectionTitle(source: string, nextTitle: string) {
  const match = source.match(
    /^(\\(?:part|chapter|section|subsection|subsubsection|paragraph|subparagraph)\s*\*?\s*\{)([\s\S]*)(\})$/
  )
  if (!match) {
    throw new Error('Unable to locate the section title in source.')
  }
  return `${match[1]}${nextTitle}${match[3]}`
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

export function useComposerSourceSync(document: ComposerDocument | null) {
  const view = useCodeMirrorViewContext()
  const { openDocWithId, getCurrentDocumentId } = useEditorManagerContext()
  const { deleteSummaryInDoc } = useProjectBlocks()

  const ensureDocReady = useCallback(
    async (docId: string, offset?: number) => {
      if (getCurrentDocumentId() !== docId) {
        await openDocWithId(docId, {
          keepCurrentView: true,
          gotoOffset: offset ?? 0,
        })
      }
      await waitForDocInView(getCurrentDocumentId, docId)
    },
    [getCurrentDocumentId, openDocWithId]
  )

  const applyMutation = useCallback(
    async (block: ComposerBlock, mutation: ComposerSourceMutation) => {
      const range = getBlockSourceRange(block)
      if (!range) {
        throw new Error('This block has no source range to update.')
      }

      await ensureDocReady(range.docId, range.from)

      if (mutation.type === 'rename-section') {
        if (block.type !== 'section' && block.type !== 'subsection') {
          throw new Error('This block cannot be renamed in source yet.')
        }

        const currentSource = view.state.doc.sliceString(range.from, range.to)
        const replacement = replaceSectionTitle(currentSource, mutation.nextTitle)

        view.dispatch({
          changes: {
            from: range.from,
            to: range.to,
            insert: replacement,
          },
        })
        return
      }

      if (mutation.type === 'update-caption') {
        if (block.type !== 'figure' && block.type !== 'table') {
          throw new Error('Only figure and table captions can be updated right now.')
        }

        const currentSource = view.state.doc.sliceString(range.from, range.to)
        const replacement = replaceCaptionText(currentSource, mutation.nextCaption)

        view.dispatch({
          changes: {
            from: range.from,
            to: range.to,
            insert: replacement,
          },
        })
        return
      }

      if (!document) {
        throw new Error('Composer document is not ready.')
      }

      if (
        block.type === 'document' ||
        block.type === 'section' ||
        block.type === 'subsection'
      ) {
        throw new Error('Only leaf blocks can be deleted right now.')
      }

      const docText = view.state.doc.toString()
      const markerDeletionRange =
        block.type === 'paragraph'
          ? expandParagraphMarkerDeletionRange(docText, range.from, range.to)
          : null
      const deletionRange = markerDeletionRange ?? {
        from: range.from,
        to: range.to,
      }

      const sourceEntityId = getPrimarySourceLink(block)?.sourceEntityId
      if (sourceEntityId) {
        try {
          await deleteSummaryInDoc(range.docId, sourceEntityId)
        } catch (error) {
          console.error('[ComposerSourceSync] Failed to delete summary:', error)
        }
      }

      view.dispatch({
        changes: {
          from: deletionRange.from,
          to: deletionRange.to,
          insert: '',
        },
      })
    },
    [deleteSummaryInDoc, document, ensureDocReady, view]
  )

  return {
    applyMutation,
  }
}
