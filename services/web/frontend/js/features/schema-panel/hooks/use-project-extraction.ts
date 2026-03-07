import { useState, useCallback, useEffect, useMemo, useRef } from 'react'
import { getJSON } from '@/infrastructure/fetch-json'
import { useProjectContext } from '@/shared/context/project-context'
import { useEditorManagerContext } from '@/features/ide-react/context/editor-manager-context'
import { EditorView } from '@codemirror/view'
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

        // Lightweight interval: only re-extract when doc object changes
        const timer = setInterval(() => {
            const currentDoc = view.state.doc
            if (currentDoc !== liveStateRef.current.docObj) {
                doLiveExtract(view)
            }
        }, 500)

        return () => clearInterval(timer)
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
