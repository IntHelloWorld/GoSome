import { useCallback, useEffect, useRef, useState } from 'react'
import { FetchError } from '@/infrastructure/fetch-json'
import type {
  DocExtraction,
  RemoveSectionParams,
  UpdateParagraphParams,
  UpdateSectionParams,
} from '../types/document-extraction'
import {
  buildProjectExtractions,
  type ProjectSourceDocument,
} from '../utils/project-structure-extraction'
import { fetchProjectSourceDocuments } from '../utils/project-source-documents'
import { normalizeProjectStructuralMarkers } from '../utils/project-structural-marker-normalization'

interface ProjectStructureState {
  extractions: DocExtraction[]
  generation: number
  loading: boolean
  error: Error | null
}

interface FetchStructuresOptions {
  fresh?: boolean
  normalizeMarkers?: boolean
}

const projectStructureCache = new Map<string, DocExtraction[]>()
const EMPTY_EXTRACTIONS: DocExtraction[] = []
const MAX_MARKER_NORMALIZATION_ATTEMPTS = 2

function isSourceOpConflict(error: unknown) {
  return error instanceof FetchError && error.response?.status === 409
}

async function normalizeProjectStructuralMarkersWithRetry(
  projectId: string,
  docs: ProjectSourceDocument[],
  extractions: DocExtraction[]
) {
  let currentDocs = docs
  let currentExtractions = extractions
  let didNormalize = false

  for (
    let attempt = 1;
    attempt <= MAX_MARKER_NORMALIZATION_ATTEMPTS;
    attempt++
  ) {
    try {
      didNormalize =
        (await normalizeProjectStructuralMarkers(
          projectId,
          currentDocs,
          currentExtractions
        )) || didNormalize
      return { docs: currentDocs, extractions: currentExtractions, didNormalize }
    } catch (error) {
      if (
        !isSourceOpConflict(error) ||
        attempt === MAX_MARKER_NORMALIZATION_ATTEMPTS
      ) {
        throw error
      }

      currentDocs = await fetchProjectSourceDocuments(projectId, {
        fresh: true,
      })
      currentExtractions = buildProjectExtractions(currentDocs)
    }
  }

  return { docs: currentDocs, extractions: currentExtractions, didNormalize }
}

export function useProjectStructureData(
  projectId: string,
  options: {
    isGenerationCurrent?: (generation: number) => boolean
    onUpdateDocExtraction?: (
      docId: string,
      updater: (extraction: DocExtraction) => DocExtraction
    ) => void
  } = {}
) {
  const { isGenerationCurrent, onUpdateDocExtraction } = options
  const cachedExtractions =
    projectStructureCache.get(projectId) ?? EMPTY_EXTRACTIONS
  const [state, setState] = useState<ProjectStructureState>({
    extractions: cachedExtractions,
    generation: 0,
    loading: cachedExtractions.length === 0,
    error: null,
  })
  const extractionsRef = useRef(cachedExtractions)
  const latestFetchRequestIdRef = useRef(0)

  useEffect(() => {
    extractionsRef.current = state.extractions
  }, [state.extractions])

  useEffect(() => {
    setState(prev => {
      const nextLoading = cachedExtractions.length === 0
      if (
        prev.extractions === cachedExtractions &&
        prev.generation === 0 &&
        prev.loading === nextLoading &&
        prev.error === null
      ) {
        return prev
      }

      return {
        extractions: cachedExtractions,
        generation: 0,
        loading: nextLoading,
        error: null,
      }
    })
    latestFetchRequestIdRef.current = 0
  }, [projectId, cachedExtractions])

  const fetchStructures = useCallback(
    async (generation = 0, options: FetchStructuresOptions = {}) => {
      const requestId = latestFetchRequestIdRef.current + 1
      latestFetchRequestIdRef.current = requestId

      setState(prev => ({
        ...prev,
        loading: prev.extractions.length === 0,
        error: null,
      }))

      try {
        let docs = await fetchProjectSourceDocuments(projectId, {
          fresh: options.fresh,
        })
        let newExtractions = buildProjectExtractions(docs)
        let didNormalize = false
        if (options.normalizeMarkers) {
          try {
            const normalizationResult =
              await normalizeProjectStructuralMarkersWithRetry(
                projectId,
                docs,
                newExtractions
              )
            docs = normalizationResult.docs
            newExtractions = normalizationResult.extractions
            didNormalize = normalizationResult.didNormalize
          } catch (error) {
            console.warn(
              '[useProjectStructure] Failed to normalize structural markers:',
              error
            )
          }
        }

        if (didNormalize) {
          docs = await fetchProjectSourceDocuments(projectId, {
            fresh: true,
          })
          newExtractions = buildProjectExtractions(docs)
        }

        if (
          requestId !== latestFetchRequestIdRef.current ||
          isGenerationCurrent?.(generation) === false
        ) {
          return
        }

        projectStructureCache.set(projectId, newExtractions)
        setState({
          extractions: newExtractions,
          generation,
          loading: false,
          error: null,
        })
      } catch (error) {
        console.error('[useProjectStructure] Failed to fetch:', error)
        if (
          requestId !== latestFetchRequestIdRef.current ||
          isGenerationCurrent?.(generation) === false
        ) {
          return
        }

        setState(prev => ({
          ...prev,
          generation,
          loading: false,
          error: error as Error,
        }))
      }
    },
    [isGenerationCurrent, projectId]
  )

  useEffect(() => {
    fetchStructures(0, { fresh: true, normalizeMarkers: true })
  }, [fetchStructures])

  const updateDocExtraction = useCallback(
    (docId: string, updater: (extraction: DocExtraction) => DocExtraction) => {
      const applyUpdates = (extractions: DocExtraction[]) =>
        extractions.map(extraction =>
          extraction.docId === docId ? updater(extraction) : extraction
        )

      setState(prev => ({
        ...prev,
        extractions: applyUpdates(prev.extractions),
      }))

      const cached = projectStructureCache.get(projectId) ?? []
      projectStructureCache.set(projectId, applyUpdates(cached))
      onUpdateDocExtraction?.(docId, updater)
    },
    [onUpdateDocExtraction, projectId]
  )

  const updateSection = useCallback(
    (params: UpdateSectionParams) => {
      updateDocExtraction(params.docId, extraction => ({
        ...extraction,
        sections: extraction.sections.map(section =>
          section.from === params.from && section.to === params.to
            ? { ...section, title: params.title }
            : section
        ),
      }))
    },
    [updateDocExtraction]
  )

  const updateParagraph = useCallback(
    (params: UpdateParagraphParams) => {
      updateDocExtraction(params.docId, extraction => ({
        ...extraction,
        paragraphs: extraction.paragraphs.map(paragraph =>
          paragraph.id === params.paragraphId
            ? { ...paragraph, ...params.patch }
            : paragraph
        ),
      }))
    },
    [updateDocExtraction]
  )

  const removeParagraph = useCallback(
    (docId: string, paragraphId: string) => {
      updateDocExtraction(docId, extraction => ({
        ...extraction,
        paragraphs: extraction.paragraphs.filter(
          paragraph => paragraph.id !== paragraphId
        ),
      }))
    },
    [updateDocExtraction]
  )

  const removeSection = useCallback(
    (params: RemoveSectionParams) => {
      updateDocExtraction(params.docId, extraction => ({
        ...extraction,
        sections: extraction.sections.filter(
          section => !(section.from >= params.from && section.to <= params.to)
        ),
        paragraphs: extraction.paragraphs.filter(
          paragraph => !(paragraph.from >= params.from && paragraph.to <= params.to)
        ),
      }))
    },
    [updateDocExtraction]
  )

  return {
    state,
    extractionsRef,
    fetchStructures,
    updateDocExtraction,
    updateSection,
    updateParagraph,
    removeParagraph,
    removeSection,
  }
}
