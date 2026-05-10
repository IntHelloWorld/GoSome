import { useState, useCallback, useEffect, useMemo, useRef } from 'react'
import { EditorView } from '@codemirror/view'
import { Annotation, StateEffect } from '@codemirror/state'
import { ensureSyntaxTree } from '@codemirror/language'
import { useProjectContext } from '@/shared/context/project-context'
import { useEditorManagerContext } from '@/features/ide-react/context/editor-manager-context'
import { useEditorOpenDocContext } from '@/features/ide-react/context/editor-open-doc-context'
import { deleteJSON } from '@/infrastructure/fetch-json'
import { dispatchComposerSummaryDeleted } from '@/features/composer/utils/composer-summary-events'
import type { DocExtraction } from '../types/document-extraction'
import {
  createLatexStructureExtractors,
  extractLatexStructure,
  parseLatex,
} from '../utils/latex-structure-extraction'
import {
  createIncludeStructureExtractor,
  getIncludeMarkerFixChanges,
} from '../utils/include-markers'
import {
  getBlockEnvironmentMarkerFixChanges,
  getParagraphMarkerIdChanges,
} from '../utils/paragraph-markers'
import { getSectionMarkerFixChanges } from '../utils/section-markers'
import { composerGeneratedSourceAnnotation } from '@/features/composer/utils/composer-editor-annotations'
import { useProjectStructureData } from './use-project-structure-data'
import { getIncludeMarkerCandidates } from '../utils/project-structure-extraction'
import { clearProjectSourceDocumentCache } from '../utils/project-source-documents'
import {
  createEmptyLiveProjectStructureState,
  getAffectedParagraphIds,
  mapLiveStateThroughDocumentChange,
  mergeLiveExtractionIntoExtractions,
  type LiveProjectStructureState,
} from '../utils/project-structure-live'
import { collectComposerShortIds } from '../utils/composer-block-id-pool'

const structureNormalizationAnnotation = Annotation.define<boolean>()
const STRUCTURE_REFETCH_DEBOUNCE_MS = 1200

function collectComposerBlockIdsFromExtraction(extraction: DocExtraction) {
  return collectComposerShortIds(
    [
      ...(extraction.sections ?? []).map(section => section.id),
      ...(extraction.paragraphs ?? []).map(paragraph => paragraph.id),
      ...(extraction.includedFiles ?? []).map(includedFile => includedFile.markerId),
      ...(extraction.includeMarkerId ? [extraction.includeMarkerId] : []),
    ]
  )
}

function buildProjectBlockIdRegistry(extractions: DocExtraction[]) {
  return new Map(
    extractions.map(extraction => [
      extraction.docId,
      collectComposerBlockIdsFromExtraction(extraction),
    ])
  )
}

function collectReservedComposerBlockIds(
  registry: Map<string, string[]>,
  currentDocId: string
) {
  return Array.from(registry.entries())
    .filter(([docId]) => docId !== currentDocId)
    .flatMap(([, ids]) => ids)
}

function getRemovedParagraphIds(
  previousExtraction: DocExtraction | null | undefined,
  nextExtraction: DocExtraction
) {
  if (!previousExtraction || previousExtraction.docId !== nextExtraction.docId) {
    return []
  }

  const nextIds = new Set(
    nextExtraction.paragraphs.map(paragraph => paragraph.id)
  )

  return previousExtraction.paragraphs
    .map(paragraph => paragraph.id)
    .filter(paragraphId => !nextIds.has(paragraphId))
}

export function useProjectStructure(
  view: EditorView | null,
  activationKey?: unknown
) {
  const { projectId } = useProjectContext()
  const { getCurrentDocumentId } = useEditorManagerContext()
  const { currentDocumentId } = useEditorOpenDocContext()
  const structureGenerationRef = useRef(0)
  const projectBlockIdRegistryRef = useRef(new Map<string, string[]>())
  const liveStateRef = useRef<LiveProjectStructureState>(
    createEmptyLiveProjectStructureState()
  )
  const dirtyParagraphIdsRef = useRef(new Set<string>())
  const [liveTick, setLiveTick] = useState(0)
  const [liveMergeSuppressed, setLiveMergeSuppressed] = useState(false)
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
    projectBlockIdRegistryRef.current = new Map()
    liveStateRef.current = createEmptyLiveProjectStructureState()
    dirtyParagraphIdsRef.current.clear()
  }, [projectId])

  useEffect(() => {
    projectBlockIdRegistryRef.current = buildProjectBlockIdRegistry(state.extractions)
  }, [state.extractions])

  const getNextGeneration = useCallback(() => {
    structureGenerationRef.current += 1
    return structureGenerationRef.current
  }, [])
  const refetchStructures = useCallback(
    (generation = structureGenerationRef.current) => fetchStructures(generation),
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
      extractors: createLatexStructureExtractors([
        createIncludeStructureExtractor({
          hostPath: currentExtraction?.path ?? prev.extraction?.path ?? '',
          candidates: getIncludeMarkerCandidates(extractionsRef.current, docId),
        }),
      ]),
    })
    const sections = extraction.sections
    const paragraphs = extraction.paragraphs.map(
      paragraph =>
        dirtyParagraphIdsRef.current.has(paragraph.id)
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

    liveStateRef.current = {
      generation,
      docId,
      docObj: cmDoc,
      text,
      extraction: nextExtraction,
      includedFiles,
    }
    projectBlockIdRegistryRef.current = new Map(
      projectBlockIdRegistryRef.current
    ).set(docId, collectComposerBlockIdsFromExtraction(nextExtraction))
    deleteParagraphSummaries(docId, removedParagraphIds)
    setLiveTick(t => t + 1)
  }, [deleteParagraphSummaries])

  const normalizeDocumentMarkers = useCallback((editorView: EditorView) => {
    const currentDocId = getDocIdRef.current()
    if (!currentDocId) {
      return false
    }

    const text = editorView.state.doc.toString()
    const tree =
      ensureSyntaxTree(editorView.state, editorView.state.doc.length, 200) ||
      parseLatex(text)
    const { sections } = extractLatexStructure({
      text,
      tree,
      docId: currentDocId,
    })
    const reservedIds = collectReservedComposerBlockIds(
      projectBlockIdRegistryRef.current,
      currentDocId
    )
    const paragraphMarkerChanges = getParagraphMarkerIdChanges(text, reservedIds)
    const figureMarkerChanges = getBlockEnvironmentMarkerFixChanges(
      text,
      'figure',
      reservedIds
    )
    const tableMarkerChanges = getBlockEnvironmentMarkerFixChanges(
      text,
      'table',
      reservedIds
    )
    const sectionMarkerChanges = getSectionMarkerFixChanges(
      text,
      sections,
      reservedIds
    )
    const hostExtraction = extractionsRef.current.find(
      extraction => extraction.docId === currentDocId
    )
    const hostPath = hostExtraction?.path ?? liveStateRef.current.extraction?.path
    const includeMarkerChanges =
      hostPath
        ? getIncludeMarkerFixChanges(
            text,
            hostPath,
            getIncludeMarkerCandidates(extractionsRef.current, currentDocId),
            tree,
            reservedIds
          )
        : []
    const changes = [
      ...paragraphMarkerChanges,
      ...figureMarkerChanges,
      ...tableMarkerChanges,
      ...sectionMarkerChanges,
      ...includeMarkerChanges,
    ].sort((left, right) => right.from - left.from)

    if (changes.length === 0) {
      return false
    }

    editorView.dispatch({
      annotations: [
        composerGeneratedSourceAnnotation.of(true),
        structureNormalizationAnnotation.of(true),
      ],
      changes,
    })

    return true
  }, [])

  useEffect(() => {
    if (!view) return

    const scheduleStructureRefetch = (generation = structureGenerationRef.current) => {
      if (structureRefetchTimerRef.current) {
        clearTimeout(structureRefetchTimerRef.current)
      }

      structureRefetchTimerRef.current = setTimeout(() => {
        structureRefetchTimerRef.current = null
        void refetchStructures(generation)
      }, STRUCTURE_REFETCH_DEBOUNCE_MS)
    }

    const scheduleNormalizationPass = (editorView: EditorView, delayMs = 0) => {
      if (normalizationTimerRef.current) {
        clearTimeout(normalizationTimerRef.current)
      }

      normalizationTimerRef.current = window.setTimeout(() => {
        normalizationTimerRef.current = null

        normalizeDocumentMarkers(editorView)
      }, delayMs)
    }

    scheduleNormalizationPass(view)

    doLiveExtract(view)

    let debounceTimer: ReturnType<typeof setTimeout> | null = null

    const extension = EditorView.updateListener.of(update => {
      if (!update.docChanged) return

      const generation = getNextGeneration()
      const changedDocId = getDocIdRef.current()
      if (changedDocId) {
        clearProjectSourceDocumentCache(projectId, changedDocId)
      }

      const isComposerGeneratedChange = update.transactions.some(transaction =>
        Boolean(transaction.annotation(composerGeneratedSourceAnnotation))
      )
      const isNormalizationChange = update.transactions.some(transaction =>
        Boolean(transaction.annotation(structureNormalizationAnnotation))
      )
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
        if (!isNormalizationChange) {
          scheduleNormalizationPass(update.view)
        }
        return
      }

      const live = liveStateRef.current
      if (live.extraction) {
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
      scheduleNormalizationPass(update.view, 300)
      scheduleStructureRefetch(generation)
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
    normalizeDocumentMarkers(view)
  }, [doLiveExtract, normalizeDocumentMarkers, state.extractions, view])

  const extractions = useMemo(() => {
    return liveMergeSuppressed
      ? state.extractions
      : mergeLiveExtractionIntoExtractions(
          state.extractions,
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
      normalizeDocumentMarkers,
      normalizeCurrentDocumentMarkers,
    ]
  )
}
