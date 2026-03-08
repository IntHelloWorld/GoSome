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

export function useProjectExtraction(view: EditorView | null) {
    const { projectId } = useProjectContext()
    const { getCurrentDocumentId } = useEditorManagerContext()
    const [state, setState] = useState<ProjectExtractionState>({
        extractions: [],
        loading: true,
        error: null,
    })

    // To avoid parsing loop, we keep track of the last doc identity and the extracted data
    const liveStateRef = useRef<{
        docId: string | null
        docObj: any // CodeMirror Text
        extraction: DocExtraction | null
    }>({ docId: null, docObj: null, extraction: null })

    const [liveTick, setLiveTick] = useState(0) // Forces array rebuild when live doc changes

    // Fetch initial project-wide document texts
    const fetchStructures = useCallback(async () => {
        setState(prev => ({ ...prev, loading: true, error: null }))
        try {
            const response = await getJSON<{
                docs: { docId: string; name: string; path: string; content: string }[]
            }>(`/project/${projectId}/doc-structures`)

            // Process all documents with Lezer
            const newExtractions: DocExtraction[] = response.docs.map(doc => {
                const text = doc.content || ''
                const tree = parseLatex(text)
                const sections = extractSectionsFromTree(text, tree)
                const paragraphs = extractParagraphsFromMarkers(text, tree, sections, doc.docId)
                return {
                    docId: doc.docId,
                    name: doc.name,
                    path: doc.path,
                    sections,
                    paragraphs
                }
            })

            setState({ extractions: newExtractions, loading: false, error: null })
        } catch (error) {
            console.error('[useProjectExtraction] Failed to fetch:', error)
            setState(prev => ({ ...prev, loading: false, error: error as Error }))
        }
    }, [projectId])

    useEffect(() => {
        fetchStructures()
    }, [fetchStructures])

    // Live extraction from the active EditorView
    const doLiveExtract = useCallback((editorView: EditorView) => {
        const docId = getCurrentDocumentId()
        if (!docId) return

        const cmState = editorView.state
        const text = cmState.doc.toString()
        const tree = ensureSyntaxTree(cmState, cmState.doc.length, 200) || parseLatex(text)

        const sections = extractSectionsFromTree(text, tree)
        const paragraphs = extractParagraphsFromMarkers(text, tree, sections, docId)

        liveStateRef.current = {
            docId,
            docObj: cmState.doc,
            extraction: {
                docId,
                name: '', // We don't overwrite name/path from live
                path: '',
                sections,
                paragraphs
            }
        }
        setLiveTick(t => t + 1)
    }, [getCurrentDocumentId])

    useEffect(() => {
        if (!view) return

        // Extract once immediately if doc changed
        if (view.state.doc !== liveStateRef.current.docObj) {
            doLiveExtract(view)
        }

        // Debounced re-extract on document changes via CodeMirror update listener.
        // This replaces setInterval polling: positions are always in sync with the doc.
        let debounceTimer: ReturnType<typeof setTimeout> | null = null

        const extension = EditorView.updateListener.of(update => {
            if (!update.docChanged) return

            // Immediately map paragraph positions so connectors stay stable
            // during the debounce window. mapPos is O(n) and very cheap.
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
    }, [view, doLiveExtract])

    // Merge backend extractions with live editor extraction
    const mergedExtractions = useMemo(() => {
        const { docId: liveId, extraction: liveExt } = liveStateRef.current
        if (!liveId || !liveExt) return state.extractions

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
    }, [state.extractions, liveTick]) // Recompute when backend state or live text changes

    return { extractions: mergedExtractions, loading: state.loading, error: state.error, refetch: fetchStructures }
}
