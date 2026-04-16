import { useState, useCallback, useEffect, useMemo, useRef } from 'react'
import { getJSON } from '@/infrastructure/fetch-json'
import { useProjectContext } from '@/shared/context/project-context'
import { useEditorManagerContext } from '@/features/ide-react/context/editor-manager-context'
import { EditorView } from '@codemirror/view'
import { StateEffect } from '@codemirror/state'
import { ensureSyntaxTree } from '@codemirror/language'
import { ExtractedParagraph } from '../types/extracted-paragraph'
import {
    parseLatex,
    extractSectionsFromTree,
    extractParagraphsFromMarkers,
    SectionInfo
} from './use-paragraph-extraction'

export interface DocExtraction {
    docId: string
    name: string
    path: string
    sections: SectionInfo[]
    paragraphs: ExtractedParagraph[]
}

interface ProjectExtractionState {
    extractions: DocExtraction[]
    loading: boolean
    error: Error | null
}

interface UpdateSectionParams {
    docId: string
    from: number
    to: number
    title: string
}

interface UpdateParagraphParams {
    docId: string
    paragraphId: string
    patch: Partial<ExtractedParagraph>
}

interface RemoveSectionParams {
    docId: string
    from: number
    to: number
}

function rangesOverlap(
    changeFrom: number,
    changeTo: number,
    paragraphFrom: number,
    paragraphTo: number
) {
    return changeFrom <= paragraphTo && changeTo >= paragraphFrom
}

const projectExtractionCache = new Map<string, DocExtraction[]>()
const LEGACY_CONTENT_START_MARKER = /^(\s*%\s*@content-start)(\s*)$/

function createComposerParagraphId() {
    const randomPart =
        typeof globalThis.crypto?.randomUUID === 'function'
            ? globalThis.crypto.randomUUID()
            : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`

    return `wf-${randomPart}`
}

function getLegacyMarkerIdChanges(text: string) {
    const changes: Array<{ from: number; to: number; insert: string }> = []
    let lineStart = 0

    while (lineStart <= text.length) {
        const lineEndIndex = text.indexOf('\n', lineStart)
        const lineEnd = lineEndIndex === -1 ? text.length : lineEndIndex
        const lineText = text.slice(lineStart, lineEnd)
        const legacyMatch = lineText.match(LEGACY_CONTENT_START_MARKER)

        if (legacyMatch) {
            changes.push({
                from: lineStart + legacyMatch[1].length,
                to: lineStart + legacyMatch[1].length,
                insert: ` wf:id=${createComposerParagraphId()}`,
            })
        }

        if (lineEndIndex === -1) {
            break
        }

        lineStart = lineEndIndex + 1
    }

    return changes
}

export function useProjectExtraction(view: EditorView | null) {
    const { projectId } = useProjectContext()
    const { getCurrentDocumentId } = useEditorManagerContext()
    const cachedExtractions = projectExtractionCache.get(projectId) ?? []
    const [state, setState] = useState<ProjectExtractionState>({
        extractions: cachedExtractions,
        loading: cachedExtractions.length === 0,
        error: null,
    })

    useEffect(() => {
        setState({
            extractions: cachedExtractions,
            loading: cachedExtractions.length === 0,
            error: null,
        })
    }, [projectId, cachedExtractions])

    const liveStateRef = useRef<{
        docId: string | null
        docObj: any // CodeMirror Text
        text: string
        extraction: DocExtraction | null
    }>({ docId: null, docObj: null, text: '', extraction: null })
    const dirtyParagraphIdsRef = useRef(new Set<string>())

    const [liveTick, setLiveTick] = useState(0)
    const legacyMarkerFixTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

    // Use a ref so doLiveExtract doesn't depend on getCurrentDocumentId,
    // keeping the callback stable and preventing CM extension accumulation.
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
                docs: { docId: string; name: string; path: string; content: string }[]
            }>(`/project/${projectId}/doc-structures`)

            const newExtractions: DocExtraction[] = response.docs.map(doc => {
                const text = doc.content || ''
                const tree = parseLatex(text)
                const sections = extractSectionsFromTree(text, tree)
                const paragraphs = extractParagraphsFromMarkers(text, tree, sections, doc.docId)
                return { docId: doc.docId, name: doc.name, path: doc.path, sections, paragraphs }
            })

            projectExtractionCache.set(projectId, newExtractions)
            setState({ extractions: newExtractions, loading: false, error: null })
        } catch (error) {
            console.error('[useProjectExtraction] Failed to fetch:', error)
            setState(prev => ({ ...prev, loading: false, error: error as Error }))
        }
    }, [projectId])

    useEffect(() => {
        if (cachedExtractions.length === 0) {
            fetchStructures()
        }
    }, [cachedExtractions.length, fetchStructures])

    const updateDocExtraction = useCallback((
        docId: string,
        updater: (extraction: DocExtraction) => DocExtraction
    ) => {
        const applyUpdates = (extractions: DocExtraction[]) =>
            extractions.map(extraction =>
                extraction.docId === docId ? updater(extraction) : extraction
            )

        setState(prev => ({
            ...prev,
            extractions: applyUpdates(prev.extractions),
        }))

        const cached = projectExtractionCache.get(projectId) ?? []
        projectExtractionCache.set(projectId, applyUpdates(cached))

        const live = liveStateRef.current
        if (live.extraction?.docId === docId) {
            liveStateRef.current = {
                ...live,
                extraction: updater(live.extraction),
            }
            setLiveTick(t => t + 1)
        }
    }, [projectId])

    const updateSection = useCallback((params: UpdateSectionParams) => {
        updateDocExtraction(params.docId, extraction => ({
            ...extraction,
            sections: extraction.sections.map(section =>
                section.from === params.from && section.to === params.to
                    ? { ...section, title: params.title }
                    : section
            ),
        }))
    }, [updateDocExtraction])

    const updateParagraph = useCallback((params: UpdateParagraphParams) => {
        updateDocExtraction(params.docId, extraction => ({
            ...extraction,
            paragraphs: extraction.paragraphs.map(paragraph =>
                paragraph.id === params.paragraphId
                    ? { ...paragraph, ...params.patch }
                    : paragraph
            ),
        }))
    }, [updateDocExtraction])

    const removeParagraph = useCallback((docId: string, paragraphId: string) => {
        updateDocExtraction(docId, extraction => ({
            ...extraction,
            paragraphs: extraction.paragraphs.filter(
                paragraph => paragraph.id !== paragraphId
            ),
        }))
    }, [updateDocExtraction])

    const removeSection = useCallback((params: RemoveSectionParams) => {
        updateDocExtraction(params.docId, extraction => ({
            ...extraction,
            sections: extraction.sections.filter(
                section => !(section.from >= params.from && section.to <= params.to)
            ),
            paragraphs: extraction.paragraphs.filter(
                paragraph => !(paragraph.from >= params.from && paragraph.to <= params.to)
            ),
        }))
    }, [updateDocExtraction])

    // Stable callback — reads docId from ref, never recreated on docId change.
    const doLiveExtract = useCallback((editorView: EditorView) => {
        const docId = getDocIdRef.current()
        if (!docId) return

        const cmDoc = editorView.state.doc
        const prev = liveStateRef.current

        // Race guard: docId already points to new doc but CM still holds old content.
        if (prev.docId && docId !== prev.docId && cmDoc === prev.docObj) {
            return
        }

        const text = cmDoc === prev.docObj ? prev.text : cmDoc.toString()
        const tree = ensureSyntaxTree(editorView.state, cmDoc.length, 200) || parseLatex(text)
        const sections = extractSectionsFromTree(text, tree)
        const paragraphs = extractParagraphsFromMarkers(text, tree, sections, docId)
            .map(paragraph =>
                dirtyParagraphIdsRef.current.has(paragraph.id)
                    ? { ...paragraph, isTextUnsynced: true }
                    : paragraph
            )

        liveStateRef.current = {
            docId, docObj: cmDoc, text,
            extraction: { docId, name: '', path: '', sections, paragraphs }
        }
        setLiveTick(t => t + 1)
    }, []) // stable — no deps

    useEffect(() => {
        if (!view) return

        const scheduleLegacyMarkerFix = () => {
            if (legacyMarkerFixTimerRef.current) {
                clearTimeout(legacyMarkerFixTimerRef.current)
            }

            legacyMarkerFixTimerRef.current = setTimeout(() => {
                legacyMarkerFixTimerRef.current = null
                const changes = getLegacyMarkerIdChanges(view.state.doc.toString())
                if (changes.length === 0) {
                    return
                }

                view.dispatch({ changes })
            }, 0)
        }

        scheduleLegacyMarkerFix()

        if (view.state.doc !== liveStateRef.current.docObj) {
            doLiveExtract(view)
        }

        let debounceTimer: ReturnType<typeof setTimeout> | null = null

        const extension = EditorView.updateListener.of(update => {
            if (!update.docChanged) return

            scheduleLegacyMarkerFix()

            const live = liveStateRef.current
            if (live.extraction) {
                const affectedParagraphIds = new Set<string>()

                update.changes.iterChanges((
                    fromA: number,
                    toA: number,
                    _fromB: number,
                    _toB: number
                ) => {
                    for (const paragraph of live.extraction?.paragraphs ?? []) {
                        if (
                            rangesOverlap(
                                fromA,
                                toA,
                                paragraph.from,
                                paragraph.to
                            )
                        ) {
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
                        isTextUnsynced:
                            p.isTextUnsynced ||
                            affectedParagraphIds.has(p.id),
                    })),
                }
                liveStateRef.current = {
                    ...live,
                    docObj: update.state.doc,
                    text: update.state.doc.toString(),
                    extraction: mapped,
                }
                setLiveTick(t => t + 1)
            }

            if (debounceTimer) clearTimeout(debounceTimer)
            debounceTimer = setTimeout(() => {
                doLiveExtract(view)
                debounceTimer = null
            }, 100)
        })

        view.dispatch({ effects: StateEffect.appendConfig.of(extension) })

        return () => {
            if (debounceTimer) clearTimeout(debounceTimer)
            if (legacyMarkerFixTimerRef.current) {
                clearTimeout(legacyMarkerFixTimerRef.current)
                legacyMarkerFixTimerRef.current = null
            }
        }
    }, [view, doLiveExtract]) // doLiveExtract is stable → extension only registered once per view

    // Merge backend extractions with live editor extraction.
    // Guard: only apply live data if the CM view currently holds the same document object
    // that was parsed (docObj check). This prevents a race where getCurrentDocumentId()
    // returns the new docId before CodeMirror has actually loaded its content, causing
    // the old document's text to be mis-attributed to the new docId.
    const mergedExtractions = useMemo(() => {
        const { docId: liveId, extraction: liveExt, docObj: liveDocObj } = liveStateRef.current
        if (!liveId || !liveExt) return state.extractions

        // If the view's current doc object doesn't match what we parsed, the live data is stale.
        const viewDocMatches = view && view.state.doc === liveDocObj
        if (!viewDocMatches) return state.extractions

        return state.extractions.map(doc => {
            if (doc.docId === liveId) {
                return {
                    ...doc,
                    sections: liveExt.sections,
                    paragraphs: liveExt.paragraphs
                }
            }
            return doc
        })
    }, [state.extractions, liveTick, view]) // Recompute when backend state or live text changes

    return {
        extractions: mergedExtractions,
        loading: state.loading,
        error: state.error,
        refetch: fetchStructures,
        updateSection,
        updateParagraph,
        removeParagraph,
        removeSection,
    }
}
