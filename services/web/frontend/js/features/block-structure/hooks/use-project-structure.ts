import { useState, useCallback, useEffect, useMemo, useRef } from 'react'
import { EditorView } from '@codemirror/view'
import { StateEffect } from '@codemirror/state'
import { ensureSyntaxTree } from '@codemirror/language'
import { useProjectContext } from '@/shared/context/project-context'
import { useEditorManagerContext } from '@/features/ide-react/context/editor-manager-context'
import { useEditorOpenDocContext } from '@/features/ide-react/context/editor-open-doc-context'
import { deleteJSON } from '@/infrastructure/fetch-json'
import { dispatchComposerSummaryDeleted } from '@/features/composer/utils/composer-summary-events'
import type { DocExtraction } from '../model/document-extraction'
import {
  extractLatexStructure,
  hasIncompleteSectionCommand,
  parseLatex,
} from '../latex'
import { normalizeFreshProjectStructuralMarkers } from '../markers/normalization'
import { composerGeneratedSourceAnnotation } from '@/features/composer/utils/composer-editor-annotations'
import { useProjectStructureData } from './use-project-structure-data'
import {
  clearProjectSourceDocumentCache,
  getIncludeMarkerCandidates,
} from '../project'
import {
  createEmptyLiveProjectStructureState,
  extractionsEqual,
  getAffectedParagraphIds,
  getRemovedParagraphIds,
  mapLiveStateThroughDocumentChange,
  mergeLiveExtractionIntoExtractions,
  hasDuplicateMarkerIds,
  type LiveProjectStructureState,
} from '../project'
import { signalWithTimeout } from '@/utils/abort-signal'
import { isUserInputTransaction } from './project-structure-editor-sync'
import { useDocumentMarkerNormalization } from './use-document-marker-normalization'

const STRUCTURE_REFETCH_DEBOUNCE_MS = 1200
const PROJECT_INITIALIZATION_SAVE_TIMEOUT_MS = 10000

export function useProjectStructure(
  view: EditorView | null,
  activationKey?: unknown
) {
  const { projectId } = useProjectContext()
  const { getCurrentDocumentId, openDocWithId, openDocs } =
    useEditorManagerContext()
  const { currentDocumentId } = useEditorOpenDocContext()
  const structureGenerationRef = useRef(0)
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
  const getActiveDocumentId = useCallback(() => getDocIdRef.current(), [])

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
          ? { ...paragraph, isSummaryStale: true }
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

  const normalizeDocumentMarkers = useDocumentMarkerNormalization({
    projectId,
    getCurrentDocumentId: getActiveDocumentId,
    openDocs,
    extractionsRef,
    liveStateRef,
    dirtyParagraphIdsRef,
  })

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

  const clearPendingStructureUpdates = useCallback(() => {
    if (normalizationTimerRef.current) {
      clearTimeout(normalizationTimerRef.current)
      normalizationTimerRef.current = null
    }
    if (structureRefetchTimerRef.current) {
      clearTimeout(structureRefetchTimerRef.current)
      structureRefetchTimerRef.current = null
    }
  }, [])

  const initializeProjectMarkers = useCallback(async () => {
    clearPendingStructureUpdates()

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
    clearPendingStructureUpdates()
    clearProjectSourceDocumentCache(projectId)
    invalidateLiveExtraction()
    await refetchStructures(getNextGeneration(), { fresh: true, force: true })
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
    return result.didNormalize
  }, [
    clearPendingStructureUpdates,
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
