import { useState, useCallback, useEffect, useMemo, useRef } from 'react'
import { EditorView } from '@codemirror/view'
import { StateEffect } from '@codemirror/state'
import { ensureSyntaxTree } from '@codemirror/language'
import { getJSON } from '@/infrastructure/fetch-json'
import { useProjectContext } from '@/shared/context/project-context'
import { useEditorManagerContext } from '@/features/ide-react/context/editor-manager-context'
import type {
  DocExtraction,
  RemoveSectionParams,
  UpdateParagraphParams,
  UpdateSectionParams,
} from '../types/document-extraction'
import {
  extractParagraphsFromMarkers,
  extractSectionsFromTree,
  parseLatex,
} from '../utils/latex-structure-extraction'
import { getParagraphMarkerIdChanges } from '../utils/paragraph-markers'
import { getSectionMarkerFixChanges } from '../utils/section-markers'
import { composerGeneratedSourceAnnotation } from '@/features/composer/utils/composer-editor-annotations'

interface ProjectStructureState {
  extractions: DocExtraction[]
  loading: boolean
  error: Error | null
}

function rangesOverlap(
  changeFrom: number,
  changeTo: number,
  paragraphFrom: number,
  paragraphTo: number
) {
  return changeFrom <= paragraphTo && changeTo >= paragraphFrom
}

const projectStructureCache = new Map<string, DocExtraction[]>()
const EMPTY_EXTRACTIONS: DocExtraction[] = []

export function useProjectStructure(view: EditorView | null) {
  const { projectId } = useProjectContext()
  const { getCurrentDocumentId } = useEditorManagerContext()
  const cachedExtractions =
    projectStructureCache.get(projectId) ?? EMPTY_EXTRACTIONS
  const [state, setState] = useState<ProjectStructureState>({
    extractions: cachedExtractions,
    loading: cachedExtractions.length === 0,
    error: null,
  })
  const extractionsRef = useRef(cachedExtractions)

  useEffect(() => {
    extractionsRef.current = state.extractions
  }, [state.extractions])

  useEffect(() => {
    setState(prev => {
      const nextLoading = cachedExtractions.length === 0
      if (
        prev.extractions === cachedExtractions &&
        prev.loading === nextLoading &&
        prev.error === null
      ) {
        return prev
      }

      return {
        extractions: cachedExtractions,
        loading: nextLoading,
        error: null,
      }
    })
  }, [projectId, cachedExtractions])

  const liveStateRef = useRef<{
    docId: string | null
    docObj: any
    text: string
    extraction: DocExtraction | null
    includeCommandRanges: Map<
      string,
      {
        from?: number
        to?: number
      }
    >
  }>({
    docId: null,
    docObj: null,
    text: '',
    extraction: null,
    includeCommandRanges: new Map(),
  })
  const dirtyParagraphIdsRef = useRef(new Set<string>())
  const [liveTick, setLiveTick] = useState(0)
  const legacyMarkerFixTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const sectionMarkerFixTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const getDocIdRef = useRef(getCurrentDocumentId)
  useEffect(() => {
    getDocIdRef.current = getCurrentDocumentId
  }, [getCurrentDocumentId])

  const fetchStructures = useCallback(async () => {
    setState(prev => ({
      ...prev,
      loading: prev.extractions.length === 0,
      error: null,
    }))
    try {
      const response = await getJSON<{
        docs: {
          docId: string
          name: string
          path: string
          content: string
          includedByDocId?: string | null
          includeCommandFrom?: number
          includeCommandTo?: number
        }[]
      }>(`/project/${projectId}/doc-structures`)

      const newExtractions: DocExtraction[] = response.docs.map(doc => {
        const text = doc.content || ''
        const tree = parseLatex(text)
        const sections = extractSectionsFromTree(text, tree)
        const paragraphs = extractParagraphsFromMarkers(text, tree, sections, doc.docId)
        return {
          docId: doc.docId,
          name: doc.name,
          path: doc.path,
          includedByDocId: doc.includedByDocId,
          includeCommandFrom: doc.includeCommandFrom,
          includeCommandTo: doc.includeCommandTo,
          sections,
          paragraphs,
        }
      })

      projectStructureCache.set(projectId, newExtractions)
      setState({ extractions: newExtractions, loading: false, error: null })
    } catch (error) {
      console.error('[useProjectStructure] Failed to fetch:', error)
      setState(prev => ({ ...prev, loading: false, error: error as Error }))
    }
  }, [projectId])

  useEffect(() => {
    fetchStructures()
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

      const live = liveStateRef.current
      if (live.extraction?.docId === docId) {
        liveStateRef.current = {
          ...live,
          extraction: updater(live.extraction),
        }
        setLiveTick(t => t + 1)
      }
    },
    [projectId]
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

  const doLiveExtract = useCallback((editorView: EditorView) => {
    const docId = getDocIdRef.current()
    if (!docId) return

    const cmDoc = editorView.state.doc
    const prev = liveStateRef.current

    if (prev.docId && docId !== prev.docId && cmDoc === prev.docObj) {
      return
    }

    const text = cmDoc.toString()
    const tree = ensureSyntaxTree(editorView.state, cmDoc.length, 200) || parseLatex(text)
    const sections = extractSectionsFromTree(text, tree)
    const paragraphs = extractParagraphsFromMarkers(text, tree, sections, docId).map(
      paragraph =>
        dirtyParagraphIdsRef.current.has(paragraph.id)
          ? { ...paragraph, isTextUnsynced: true }
          : paragraph
    )
    const includeCommandRanges = new Map(
      extractionsRef.current
        .filter(extraction => extraction.includedByDocId === docId)
        .map(extraction => [
          extraction.docId,
          {
            from: extraction.includeCommandFrom,
            to: extraction.includeCommandTo,
          },
        ])
    )

    liveStateRef.current = {
      docId,
      docObj: cmDoc,
      text,
      extraction: { docId, name: '', path: '', sections, paragraphs },
      includeCommandRanges,
    }
    setLiveTick(t => t + 1)
  }, [])

  useEffect(() => {
    if (!view) return

    const scheduleLegacyMarkerFix = () => {
      if (legacyMarkerFixTimerRef.current) {
        clearTimeout(legacyMarkerFixTimerRef.current)
      }

      legacyMarkerFixTimerRef.current = setTimeout(() => {
        legacyMarkerFixTimerRef.current = null
        const changes = getParagraphMarkerIdChanges(view.state.doc.toString())
        if (changes.length === 0) {
          return
        }

        view.dispatch({ changes })
      }, 0)
    }

    const scheduleSectionMarkerFix = () => {
      if (sectionMarkerFixTimerRef.current) {
        clearTimeout(sectionMarkerFixTimerRef.current)
      }

      sectionMarkerFixTimerRef.current = setTimeout(() => {
        sectionMarkerFixTimerRef.current = null
        const text = view.state.doc.toString()
        const tree =
          ensureSyntaxTree(view.state, view.state.doc.length, 200) || parseLatex(text)
        const sections = extractSectionsFromTree(text, tree)
        const changes = getSectionMarkerFixChanges(text, sections)
        if (changes.length === 0) {
          return
        }

        view.dispatch({
          annotations: composerGeneratedSourceAnnotation.of(true),
          changes,
        })
      }, 0)
    }

    scheduleLegacyMarkerFix()
    scheduleSectionMarkerFix()

    if (view.state.doc !== liveStateRef.current.docObj) {
      doLiveExtract(view)
    }

    let debounceTimer: ReturnType<typeof setTimeout> | null = null

    const extension = EditorView.updateListener.of(update => {
      if (!update.docChanged) return

      scheduleLegacyMarkerFix()
      scheduleSectionMarkerFix()

      const isComposerGeneratedChange = update.transactions.some(transaction =>
        Boolean(transaction.annotation(composerGeneratedSourceAnnotation))
      )

      if (isComposerGeneratedChange) {
        const live = liveStateRef.current
        if (live.extraction) {
          liveStateRef.current = {
            ...live,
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
        const nextText = update.state.doc.toString()
        const affectedParagraphIds = new Set<string>()

        update.changes.iterChanges((fromA: number, toA: number) => {
          for (const paragraph of live.extraction?.paragraphs ?? []) {
            if (rangesOverlap(fromA, toA, paragraph.from, paragraph.to)) {
              affectedParagraphIds.add(paragraph.id)
            }
          }
        })

        affectedParagraphIds.forEach(paragraphId => {
          dirtyParagraphIdsRef.current.add(paragraphId)
        })

        const mapped = {
          ...live.extraction,
          paragraphs: live.extraction.paragraphs.map(p => ({
            ...p,
            from: update.changes.mapPos(p.from, 1),
            to: update.changes.mapPos(p.to, -1),
            isTextUnsynced: p.isTextUnsynced || affectedParagraphIds.has(p.id),
          })),
        }
        const includeCommandRanges = new Map(live.includeCommandRanges)
        includeCommandRanges.forEach((range, includedDocId) => {
          includeCommandRanges.set(includedDocId, {
            from:
              range.from === undefined
                ? undefined
                : update.changes.mapPos(range.from, 1),
            to:
              range.to === undefined
                ? undefined
                : update.changes.mapPos(range.to, -1),
          })
        })
        liveStateRef.current = {
          ...live,
          docObj: update.state.doc,
          text: nextText,
          extraction: mapped,
          includeCommandRanges,
        }
        setLiveTick(t => t + 1)
      }

      if (debounceTimer) {
        clearTimeout(debounceTimer)
      }

      debounceTimer = setTimeout(() => {
        doLiveExtract(update.view)
      }, 150)
    })

    view.dispatch({ effects: StateEffect.appendConfig.of(extension) })

    return () => {
      if (debounceTimer) {
        clearTimeout(debounceTimer)
      }
      if (legacyMarkerFixTimerRef.current) {
        clearTimeout(legacyMarkerFixTimerRef.current)
        legacyMarkerFixTimerRef.current = null
      }
      if (sectionMarkerFixTimerRef.current) {
        clearTimeout(sectionMarkerFixTimerRef.current)
        sectionMarkerFixTimerRef.current = null
      }
    }
  }, [doLiveExtract, view])

  const extractions = useMemo(() => {
    const liveState = liveStateRef.current
    const live = liveState.extraction
    if (!live) {
      return state.extractions
    }

    let foundLiveDoc = false
    const merged = state.extractions.map(extraction => {
      if (extraction.docId !== live.docId) {
        if (extraction.includedByDocId !== live.docId) {
          return extraction
        }

        const includeCommandRange = liveState.includeCommandRanges.get(
          extraction.docId
        )
        if (!includeCommandRange) {
          return extraction
        }

        return {
          ...extraction,
          includeCommandFrom: includeCommandRange.from,
          includeCommandTo: includeCommandRange.to,
        }
      }
      foundLiveDoc = true
      return {
        ...extraction,
        sections: live.sections,
        paragraphs: live.paragraphs,
      }
    })

    if (!foundLiveDoc) {
      merged.push(live)
    }

    return merged
  }, [liveTick, state.extractions])

  return {
    extractions,
    loading: state.loading,
    error: state.error,
    refetch: fetchStructures,
    updateSection,
    updateParagraph,
    removeParagraph,
    removeSection,
  }
}
