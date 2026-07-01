import { useState, useCallback, useEffect, useMemo, useRef } from 'react'
import { EditorView } from '@codemirror/view'
import { EditorSelection, StateEffect, Transaction } from '@codemirror/state'
import { ensureSyntaxTree } from '@codemirror/language'
import { useProjectContext } from '@/shared/context/project-context'
import { useEditorManagerContext } from '@/features/ide-react/context/editor-manager-context'
import { useEditorOpenDocContext } from '@/features/ide-react/context/editor-open-doc-context'
import { deleteJSON, FetchError, postJSON } from '@/infrastructure/fetch-json'
import { dispatchComposerSummaryDeleted } from '@/features/composer/utils/composer-summary-events'
import type { DocExtraction } from '../types/document-extraction'
import {
  extractLatexStructure,
  parseLatex,
} from '../utils/latex-structure-extraction'
import { getMarkerNormalizationChanges } from '../utils/marker-normalization-visitor'
import {
  getLineEnd,
  isSectionMarkerLine,
  scanLines,
} from '../utils/composer-marker-lines'
import { composerGeneratedSourceAnnotation } from '@/features/composer/utils/composer-editor-annotations'
import { useProjectStructureData } from './use-project-structure-data'
import { getIncludeMarkerCandidates } from '../utils/project-structure-extraction'
import { clearProjectSourceDocumentCache } from '../utils/project-source-documents'
import { normalizeFreshProjectStructuralMarkers } from '../utils/project-structural-marker-normalization'
import type { DocumentContainer } from '@/features/ide-react/editor/document-container'
import {
  createEmptyLiveProjectStructureState,
  getAffectedParagraphIds,
  mapLiveStateThroughDocumentChange,
  mergeLiveExtractionIntoExtractions,
  hasDuplicateMarkerIds,
  type LiveProjectStructureState,
} from '../utils/project-structure-live'
import { buildReplaceOp } from '@/features/composer/utils/composer-source-edits'
import { signalWithTimeout } from '@/utils/abort-signal'

const STRUCTURE_REFETCH_DEBOUNCE_MS = 1200
const STRUCTURE_NORMALIZATION_SAVE_TIMEOUT_MS = 10000
const STRUCTURE_NORMALIZATION_EDITOR_SYNC_TIMEOUT_MS = 1000
const PROJECT_INITIALIZATION_SAVE_TIMEOUT_MS = 10000

interface ComposerSourceOpsResult {
  ok: true
  changedDocIds: string[]
  versions: Record<string, number>
  allocatedIds: Record<string, string>
}

function sleep(ms: number) {
  return new Promise(resolve => window.setTimeout(resolve, ms))
}

function findMatchingBrace(text: string, openIndex: number) {
  let depth = 0

  for (let index = openIndex; index < text.length; index++) {
    const char = text[index]
    if (char === '\\') {
      index += 1
      continue
    }

    if (char === '{') {
      depth += 1
      continue
    }

    if (char === '}') {
      depth -= 1
      if (depth === 0) {
        return index
      }
    }
  }

  return -1
}

function hasIncompleteSectionCommand(text: string) {
  const sectionCommandPattern =
    /\\(?:part|chapter|section|subsection|subsubsection|paragraph|subparagraph)\s*\*?/g
  let match: RegExpExecArray | null

  while ((match = sectionCommandPattern.exec(text))) {
    let index = match.index + match[0].length
    while (index < text.length && /\s/.test(text[index])) {
      index += 1
    }

    if (text[index] === '[') {
      const optionalEnd = text.indexOf(']', index + 1)
      if (optionalEnd === -1) {
        return true
      }
      index = optionalEnd + 1
      while (index < text.length && /\s/.test(text[index])) {
        index += 1
      }
    }

    if (text[index] !== '{' || findMatchingBrace(text, index) === -1) {
      return true
    }
  }

  return false
}

function getLineDeletionRange(
  text: string,
  line: { from: number; to: number }
) {
  let from = line.from
  let to = line.to

  if (text[to] === '\n') {
    to += 1
  } else if (from > 0 && text[from - 1] === '\n') {
    from -= 1
  }

  return { from, to }
}

function getIncompleteSectionMarkerDeletionChanges(text: string) {
  const changes: Array<{ from: number; to: number; insert: string }> = []
  const markerLinesByStart = new Map(
    scanLines(text)
      .filter(line => isSectionMarkerLine(line.text))
      .map(line => [line.from, line] as const)
  )
  const deletedMarkerStarts = new Set<number>()
  const sectionCommandPattern =
    /\\(?:part|chapter|section|subsection|subsubsection|paragraph|subparagraph)\s*\*?/g
  let match: RegExpExecArray | null

  while ((match = sectionCommandPattern.exec(text))) {
    let index = match.index + match[0].length
    while (index < text.length && /\s/.test(text[index])) {
      index += 1
    }

    if (text[index] === '[') {
      const optionalEnd = text.indexOf(']', index + 1)
      if (optionalEnd === -1) {
        index = getLineEnd(text, index)
      } else {
        index = optionalEnd + 1
        while (index < text.length && /\s/.test(text[index])) {
          index += 1
        }
      }
    }

    if (text[index] !== '{') {
      continue
    }

    if (findMatchingBrace(text, index) !== -1) {
      continue
    }

    const lineEnd = getLineEnd(text, index)
    const markerStart = lineEnd < text.length ? lineEnd + 1 : lineEnd
    const marker = markerLinesByStart.get(markerStart)
    if (!marker || deletedMarkerStarts.has(marker.from)) {
      continue
    }

    deletedMarkerStarts.add(marker.from)
    changes.push({
      ...getLineDeletionRange(text, marker),
      insert: '',
    })
  }

  return changes
}

function mapPositionThroughMarkerChanges(
  position: number,
  text: string,
  changes: Array<{ from: number; to?: number; insert: string }>
) {
  let delta = 0

  for (const change of [...changes].sort((left, right) => left.from - right.from)) {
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

function applyAllocatedIdsToMarkerChanges(
  changes: Array<{ from: number; to?: number; insert: string }>,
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

function applyMarkerChanges(
  text: string,
  changes: Array<{ from: number; to?: number; insert: string }>
) {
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

async function waitForEditorTextAfterNormalization(
  editorView: EditorView,
  params: {
    previousText: string
    expectedText: string
    timeoutMs?: number
  }
) {
  const timeoutMs =
    params.timeoutMs ?? STRUCTURE_NORMALIZATION_EDITOR_SYNC_TIMEOUT_MS
  const startedAt = Date.now()

  while (Date.now() - startedAt <= timeoutMs) {
    const currentText = editorView.state.doc.toString()
    if (currentText === params.expectedText) {
      return 'expected'
    }
    if (currentText !== params.previousText) {
      return 'changed'
    }
    await sleep(25)
  }

  return 'unchanged'
}

function isUserInputTransaction(transaction: Transaction) {
  const userEvent = transaction.annotation(Transaction.userEvent)
  return (
    userEvent?.startsWith('input') === true ||
    userEvent?.startsWith('delete') === true
  )
}

async function waitForDocumentClean(
  document: DocumentContainer,
  timeoutMs = STRUCTURE_NORMALIZATION_SAVE_TIMEOUT_MS
) {
  const startedAt = Date.now()
  document.flush()

  while (document.hasBufferedOps()) {
    if (Date.now() - startedAt > timeoutMs) {
      throw new Error('Timed out while waiting for the source document to save.')
    }

    await sleep(50)
    document.flush()
  }
}

function getRemovedParagraphIds(
  previousExtraction: DocExtraction | null | undefined,
  nextExtraction: DocExtraction
) {
  if (!previousExtraction || previousExtraction.docId !== nextExtraction.docId) {
    return []
  }

  const nextIds = new Set(
    nextExtraction.paragraphs
      .map(paragraph => paragraph.id)
      .filter((id): id is string => Boolean(id))
  )

  return previousExtraction.paragraphs
    .map(paragraph => paragraph.id)
    .filter((id): id is string => Boolean(id))
    .filter(paragraphId => !nextIds.has(paragraphId))
}

function extractionsEqual(
  previousExtraction: DocExtraction | null | undefined,
  nextExtraction: DocExtraction
) {
  return (
    JSON.stringify(previousExtraction ?? null) === JSON.stringify(nextExtraction)
  )
}

export function useProjectStructure(
  view: EditorView | null,
  activationKey?: unknown
) {
  const { projectId } = useProjectContext()
  const { getCurrentDocumentId, openDocWithId, openDocs } =
    useEditorManagerContext()
  const { currentDocumentId } = useEditorOpenDocContext()
  const structureGenerationRef = useRef(0)
  const normalizationRequestRef = useRef<Promise<boolean> | null>(null)
  const liveStateRef = useRef<LiveProjectStructureState>(
    createEmptyLiveProjectStructureState()
  )
  const dirtyParagraphIdsRef = useRef(new Set<string>())
  const [liveTick, setLiveTick] = useState(0)
  const [liveMergeSuppressed, setLiveMergeSuppressedState] = useState(false)
  const liveMergeSuppressedRef = useRef(false)
  const normalizationTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const structureRefetchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const updateLiveDocExtraction = useCallback(
    (docId: string, updater: (extraction: DocExtraction) => DocExtraction) => {
      const live = liveStateRef.current
      if (live.extraction?.docId !== docId) {
        return
      }

      liveStateRef.current = {
        ...live,
        extraction: updater(live.extraction),
      }
      setLiveTick(t => t + 1)
    },
    []
  )
  const isStructureGenerationCurrent = useCallback(
    (generation: number) => generation >= structureGenerationRef.current,
    []
  )
  const {
    state,
    extractionsRef,
    fetchStructures,
    updateSection,
    updateParagraph,
    removeParagraph,
    removeSection,
  } = useProjectStructureData(projectId, {
    isGenerationCurrent: isStructureGenerationCurrent,
    onUpdateDocExtraction: updateLiveDocExtraction,
  })

  const getDocIdRef = useRef(getCurrentDocumentId)
  useEffect(() => {
    getDocIdRef.current = getCurrentDocumentId
  }, [getCurrentDocumentId])

  useEffect(() => {
    structureGenerationRef.current = 0
    liveStateRef.current = createEmptyLiveProjectStructureState()
    dirtyParagraphIdsRef.current.clear()
    liveMergeSuppressedRef.current = false
    setLiveMergeSuppressedState(false)
  }, [projectId])

  const getNextGeneration = useCallback(() => {
    structureGenerationRef.current += 1
    return structureGenerationRef.current
  }, [])
  const setLiveMergeSuppressed = useCallback((suppressed: boolean) => {
    liveMergeSuppressedRef.current = suppressed
    if (suppressed && structureRefetchTimerRef.current) {
      clearTimeout(structureRefetchTimerRef.current)
      structureRefetchTimerRef.current = null
    }
    setLiveMergeSuppressedState(suppressed)
  }, [])
  const refetchStructures = useCallback(
    (
      generation = structureGenerationRef.current,
      options?: Parameters<typeof fetchStructures>[1]
    ) => fetchStructures(generation, options),
    [fetchStructures]
  )
  const deleteParagraphSummaries = useCallback(
    (docId: string, paragraphIds: string[]) => {
      if (paragraphIds.length === 0) {
        return
      }

      void Promise.all(
        paragraphIds.map(async paragraphId => {
          try {
            await deleteJSON(
              `/project/${projectId}/docs/${docId}/summaries/${paragraphId}`
            )
            dispatchComposerSummaryDeleted({ projectId, docId, paragraphId })
          } catch (error) {
            console.error(
              '[useProjectStructure] Failed to delete removed paragraph summary:',
              error
            )
          }
        })
      )
    },
    [projectId]
  )

  const doLiveExtract = useCallback((editorView: EditorView) => {
    const docId = getDocIdRef.current()
    if (!docId) return

    const cmDoc = editorView.state.doc
    const prev = liveStateRef.current
    const generation = structureGenerationRef.current

    if (prev.docId && docId !== prev.docId && cmDoc === prev.docObj) {
      return
    }

    const text = cmDoc.toString()
    const currentExtraction = extractionsRef.current.find(
      extraction => extraction.docId === docId
    )
    const tree =
      ensureSyntaxTree(editorView.state, cmDoc.length, 200) || parseLatex(text)
    const extraction = extractLatexStructure({
      text,
      tree,
      docId,
      includeOptions: {
        hostPath: currentExtraction?.path ?? prev.extraction?.path ?? '',
        candidates: getIncludeMarkerCandidates(extractionsRef.current, docId),
      },
    })
    const sections = extraction.sections
    const paragraphs = extraction.paragraphs.map(
      paragraph =>
        paragraph.id && dirtyParagraphIdsRef.current.has(paragraph.id)
          ? { ...paragraph, isTextUnsynced: true }
          : paragraph
    )
    const includedFiles = new Map(
      extraction.includedFiles.map((match, index) => [
        `${match.docId}:${match.markerId}:${index}`,
        {
          docId: match.docId,
          markerId: match.markerId,
          from: match.from,
          to: match.to,
        },
      ])
    )

    const nextExtraction = {
      docId,
      name: currentExtraction?.name ?? prev.extraction?.name ?? '',
      path: currentExtraction?.path ?? prev.extraction?.path ?? '',
      includedByDocId: currentExtraction?.includedByDocId ?? null,
      includeMarkerId: currentExtraction?.includeMarkerId ?? null,
      includedFiles: extraction.includedFiles,
      sections,
      paragraphs,
    }
    const removedParagraphIds = getRemovedParagraphIds(
      prev.extraction,
      nextExtraction
    )

    if (
      prev.generation === generation &&
      prev.docId === docId &&
      prev.docObj === cmDoc &&
      prev.text === text &&
      extractionsEqual(prev.extraction, nextExtraction)
    ) {
      return
    }

    liveStateRef.current = {
      generation,
      docId,
      docObj: cmDoc,
      text,
      extraction: nextExtraction,
      includedFiles,
    }
    deleteParagraphSummaries(docId, removedParagraphIds)
    setLiveTick(t => t + 1)
  }, [deleteParagraphSummaries])

  const normalizeDocumentMarkers = useCallback(async (editorView: EditorView) => {
    const currentDocId = getDocIdRef.current()
    if (!currentDocId) {
      return false
    }

    if (normalizationRequestRef.current) {
      return normalizationRequestRef.current
    }

    const document = openDocs.getOpenDocument(currentDocId)
    if (!document) {
      return false
    }

    const request = (async () => {
      await waitForDocumentClean(document)
      const snapshot = document.getSnapshot()
      const version = document.getVersion()
      if (snapshot === undefined || version === undefined) {
        throw new Error('The source document is not ready for normalization.')
      }
      if (editorView.state.doc.toString() !== snapshot) {
        return false
      }

      const changes = hasIncompleteSectionCommand(snapshot)
        ? getIncompleteSectionMarkerDeletionChanges(snapshot)
        : (() => {
            const tree = parseLatex(snapshot)
            const { sections } = extractLatexStructure({
              text: snapshot,
              tree,
              docId: currentDocId,
            })
            const hostExtraction = extractionsRef.current.find(
              extraction => extraction.docId === currentDocId
            )
            const hostPath =
              hostExtraction?.path ?? liveStateRef.current.extraction?.path
            return getMarkerNormalizationChanges({
              text: snapshot,
              tree,
              sections,
              normalizeParagraphs: true,
              normalizeBlockEnvironments: ['figure', 'table'],
              normalizeSections: true,
              normalizeIncludes: Boolean(hostPath),
              hostPath,
              includeCandidates: hostPath
                ? getIncludeMarkerCandidates(extractionsRef.current, currentDocId)
                : [],
            })
          })()

      if (changes.length === 0) {
        return false
      }

      const nextText = applyMarkerChanges(snapshot, changes)
      const op = buildReplaceOp(snapshot, nextText)
      if (op.length === 0) {
        return false
      }

      const selectionHeadBeforePost = editorView.state.selection.main.head
      let sourceOpResult: ComposerSourceOpsResult
      try {
        sourceOpResult = await postJSON<ComposerSourceOpsResult>(
          `/project/${projectId}/composer/source-ops`,
          {
            body: {
              moveId: `project-structural-normalization:${currentDocId}:${Date.now()}`,
              ops: [{ docId: currentDocId, version, op }],
            },
          }
        )
      } catch (error) {
        if (
          error instanceof FetchError &&
          error.response?.status === 409 &&
          error.data?.code === 'version-conflict'
        ) {
          return false
        }

        throw error
      }

      const allocatedChanges = applyAllocatedIdsToMarkerChanges(
        changes,
        sourceOpResult.allocatedIds
      )
      const expectedNextText = applyMarkerChanges(snapshot, allocatedChanges)
      const nextSelectionHead = mapPositionThroughMarkerChanges(
        selectionHeadBeforePost,
        snapshot,
        allocatedChanges
      )

      clearProjectSourceDocumentCache(projectId, currentDocId)
      liveStateRef.current = createEmptyLiveProjectStructureState()
      dirtyParagraphIdsRef.current.clear()
      const editorTextState = await waitForEditorTextAfterNormalization(
        editorView,
        {
          previousText: snapshot,
          expectedText: expectedNextText,
        }
      )
      if (editorTextState === 'changed') {
        return true
      }
      if (editorTextState === 'expected') {
        const clampedSelectionHead = Math.min(
          nextSelectionHead,
          editorView.state.doc.length
        )
        const selection = EditorSelection.cursor(clampedSelectionHead)
        editorView.dispatch({
          selection,
          scrollIntoView: true,
        })
        editorView.focus()
        return true
      }
      return true
    })()

    normalizationRequestRef.current = request
    try {
      return await request
    } finally {
      if (normalizationRequestRef.current === request) {
        normalizationRequestRef.current = null
      }
    }
  }, [openDocWithId, openDocs, projectId])

  const currentDocumentHasIncompleteSectionCommand = useCallback(
    (editorView: EditorView) => {
      const currentDocId = getDocIdRef.current()
      if (!currentDocId || liveStateRef.current.docId !== currentDocId) {
        return false
      }

      return hasIncompleteSectionCommand(editorView.state.doc.toString())
    },
    []
  )

  useEffect(() => {
    if (!view) return

    const scheduleStructureRefetch = (generation = structureGenerationRef.current) => {
      if (liveMergeSuppressedRef.current) {
        return
      }

      if (structureRefetchTimerRef.current) {
        clearTimeout(structureRefetchTimerRef.current)
      }

      structureRefetchTimerRef.current = setTimeout(() => {
        structureRefetchTimerRef.current = null
        void refetchStructures(generation)
      }, STRUCTURE_REFETCH_DEBOUNCE_MS)
    }

    const scheduleUserInputNormalizationPass = (
      editorView: EditorView,
      delayMs = 0
    ) => {
      if (normalizationTimerRef.current) {
        clearTimeout(normalizationTimerRef.current)
      }

      normalizationTimerRef.current = window.setTimeout(() => {
        normalizationTimerRef.current = null

        normalizeDocumentMarkers(editorView)
      }, delayMs)
    }

    doLiveExtract(view)

    let debounceTimer: ReturnType<typeof setTimeout> | null = null

    const extension = EditorView.updateListener.of(update => {
      if (!update.docChanged) return

      const generation = getNextGeneration()
      const changedDocId = getDocIdRef.current()
      if (changedDocId) {
        clearProjectSourceDocumentCache(projectId, changedDocId)
      }
      const hasIncompleteSectionCommandInUpdate = hasIncompleteSectionCommand(
        update.state.doc.toString()
      )
      if (hasIncompleteSectionCommandInUpdate && structureRefetchTimerRef.current) {
        clearTimeout(structureRefetchTimerRef.current)
        structureRefetchTimerRef.current = null
      }

      const isComposerGeneratedChange = update.transactions.some(transaction =>
        Boolean(transaction.annotation(composerGeneratedSourceAnnotation))
      )
      const isUserInputChange = update.transactions.some(isUserInputTransaction)
      if (isComposerGeneratedChange) {
        const live = liveStateRef.current
        if (live.extraction) {
          liveStateRef.current = {
            ...live,
            generation,
            docObj: update.state.doc,
            text: update.state.doc.toString(),
          }
        }

        if (debounceTimer) {
          clearTimeout(debounceTimer)
          debounceTimer = null
        }

        doLiveExtract(update.view)
        return
      }

      const live = liveStateRef.current
      if (live.extraction) {
        if (live.docId !== changedDocId || live.docObj !== update.startState.doc) {
          doLiveExtract(update.view)
          if (isUserInputChange) {
            scheduleUserInputNormalizationPass(update.view, 300)
          }
          if (!hasIncompleteSectionCommandInUpdate) {
            scheduleStructureRefetch(generation)
          }
          return
        }

        const nextText = update.state.doc.toString()
        const affectedParagraphIds = getAffectedParagraphIds(
          update.changes,
          live.extraction
        )

        affectedParagraphIds.forEach(paragraphId => {
          dirtyParagraphIdsRef.current.add(paragraphId)
        })

        liveStateRef.current = mapLiveStateThroughDocumentChange({
          live,
          generation,
          docObj: update.state.doc,
          text: nextText,
          changes: update.changes,
          affectedParagraphIds,
        })
        setLiveTick(t => t + 1)
      }

      if (debounceTimer) {
        clearTimeout(debounceTimer)
      }

      debounceTimer = setTimeout(() => {
        doLiveExtract(update.view)
      }, 150)
      if (isUserInputChange) {
        scheduleUserInputNormalizationPass(update.view, 300)
      }
      if (!hasIncompleteSectionCommandInUpdate) {
        scheduleStructureRefetch(generation)
      }
    })

    view.dispatch({ effects: StateEffect.appendConfig.of(extension) })

    return () => {
      if (debounceTimer) {
        clearTimeout(debounceTimer)
      }
      if (normalizationTimerRef.current) {
        clearTimeout(normalizationTimerRef.current)
        normalizationTimerRef.current = null
      }
      if (structureRefetchTimerRef.current) {
        clearTimeout(structureRefetchTimerRef.current)
        structureRefetchTimerRef.current = null
      }
    }
  }, [
    currentDocumentId,
    activationKey,
    doLiveExtract,
    normalizeDocumentMarkers,
    projectId,
    refetchStructures,
    view,
  ])

  useEffect(() => {
    if (!view || view.state.doc !== liveStateRef.current.docObj) {
      return
    }

    doLiveExtract(view)
    if (currentDocumentHasIncompleteSectionCommand(view)) {
      return
    }
  }, [
    currentDocumentHasIncompleteSectionCommand,
    doLiveExtract,
    state.extractions,
    view,
  ])

  const extractions = useMemo(() => {
    const stateExtractions = hasDuplicateMarkerIds(state.extractions)
      ? []
      : state.extractions

    return liveMergeSuppressed
      ? stateExtractions
      : mergeLiveExtractionIntoExtractions(
          stateExtractions,
          liveStateRef.current,
          state.generation
        )
  }, [
    liveMergeSuppressed,
    liveTick,
    state.extractions,
    state.generation,
  ])

  const normalizeCurrentDocumentMarkers = useCallback(
    () => (view ? normalizeDocumentMarkers(view) : false),
    [normalizeDocumentMarkers, view]
  )

  const invalidateLiveExtraction = useCallback(() => {
    liveStateRef.current = createEmptyLiveProjectStructureState()
    dirtyParagraphIdsRef.current.clear()
    setLiveTick(t => t + 1)
  }, [])

  const initializeProjectMarkers = useCallback(async () => {
    const abortController = new AbortController()
    const signal = signalWithTimeout(
      abortController.signal,
      PROJECT_INITIALIZATION_SAVE_TIMEOUT_MS
    )
    await openDocs.awaitBufferedOps(signal)
    if (signal.aborted) {
      throw new Error('Timed out while waiting for open documents to save.')
    }

    const result = await normalizeFreshProjectStructuralMarkers(projectId)
    clearProjectSourceDocumentCache(projectId)
    invalidateLiveExtraction()
    if (
      view &&
      currentDocumentId &&
      result.changedDocIds.includes(currentDocumentId)
    ) {
      await openDocWithId(currentDocumentId, {
        gotoOffset: view.state.selection.main.head,
        forceReopen: true,
      })
    }
    await refetchStructures(getNextGeneration(), { fresh: true })
    return result.didNormalize
  }, [
    currentDocumentId,
    getNextGeneration,
    invalidateLiveExtraction,
    openDocWithId,
    openDocs,
    projectId,
    refetchStructures,
    view,
  ])

  return useMemo(
    () => ({
      extractions,
      loading: state.loading,
      error: state.error,
      refetch: refetchStructures,
      updateSection,
      updateParagraph,
      removeParagraph,
      removeSection,
      setLiveMergeSuppressed,
      invalidateLiveExtraction,
      initializeProjectMarkers,
      normalizeDocumentMarkers,
      normalizeCurrentDocumentMarkers,
    }),
    [
      extractions,
      state.loading,
      state.error,
      refetchStructures,
      updateSection,
      updateParagraph,
      removeParagraph,
      removeSection,
      setLiveMergeSuppressed,
      invalidateLiveExtraction,
      initializeProjectMarkers,
      normalizeDocumentMarkers,
      normalizeCurrentDocumentMarkers,
    ]
  )
}
