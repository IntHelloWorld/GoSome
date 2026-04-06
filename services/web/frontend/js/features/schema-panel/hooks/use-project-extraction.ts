import { useState, useCallback, useEffect, useMemo, useRef } from 'react'
import { getJSON } from '@/infrastructure/fetch-json'
import { useProjectContext } from '@/shared/context/project-context'
import { useEditorManagerContext } from '@/features/ide-react/context/editor-manager-context'
import { EditorView } from '@codemirror/view'
import { StateEffect } from '@codemirror/state'
import { ensureSyntaxTree } from '@codemirror/language'
import { ExtractedParagraph } from '../types/schema-summary'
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

const projectExtractionCache = new Map<string, DocExtraction[]>()

export function useProjectExtraction(view: EditorView | null) {
    const { projectId } = useProjectContext()
    const { getCurrentDocumentId } = useEditorManagerContext()
    const cachedExtractions = projectExtractionCache.get(projectId) ?? []
    const [state, setState] = useState<ProjectExtractionState>({
        extractions: cachedExtractions,
        loading: cachedExtractions.length === 0,
        error: null,
    })

    const liveStateRef = useRef<{
        docId: string | null
        docObj: any // CodeMirror Text
        text: string
        extraction: DocExtraction | null
    }>({ docId: null, docObj: null, text: '', extraction: null })

    const [liveTick, setLiveTick] = useState(0)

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

    useEffect(() => { fetchStructures() }, [fetchStructures])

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

        liveStateRef.current = {
            docId, docObj: cmDoc, text,
            extraction: { docId, name: '', path: '', sections, paragraphs }
        }
        setLiveTick(t => t + 1)
    }, []) // stable — no deps

    useEffect(() => {
        if (!view) return

        if (view.state.doc !== liveStateRef.current.docObj) {
            doLiveExtract(view)
        }

        let debounceTimer: ReturnType<typeof setTimeout> | null = null

        const extension = EditorView.updateListener.of(update => {
            if (!update.docChanged) return

            const live = liveStateRef.current
            if (live.extraction) {
                const mapped = {
                    ...live.extraction,
                    paragraphs: live.extraction.paragraphs.map(p => ({
                        ...p,
                        from: update.changes.mapPos(p.from, 1),
                        to: update.changes.mapPos(p.to, -1),
                    })),
                }
                liveStateRef.current = { ...live, extraction: mapped }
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

    return { extractions: mergedExtractions, loading: state.loading, error: state.error, refetch: fetchStructures }
}
