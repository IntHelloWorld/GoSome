import { useCallback, useRef, type MutableRefObject } from 'react'
import { EditorSelection } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'
import { FetchError, postJSON } from '@/infrastructure/fetch-json'
import { buildReplaceOp } from '@/features/composer/utils/composer-source-edits'
import type { DocumentContainer } from '@/features/ide-react/editor/document-container'
import type { DocExtraction } from '../model/document-extraction'
import {
  extractLatexStructure,
  getIncompleteSectionMarkerDeletionChanges,
  hasIncompleteSectionCommand,
  parseLatex,
} from '../latex'
import { getMarkerNormalizationChanges } from '../markers/normalization'
import {
  clearProjectSourceDocumentCache,
  getIncludeMarkerCandidates,
} from '../project'
import {
  createEmptyLiveProjectStructureState,
  type LiveProjectStructureState,
} from '../project'
import {
  applyAllocatedIdsToSourceChanges,
  applyTextChanges,
  mapPositionThroughSourceChanges,
} from '../source'
import {
  waitForDocumentClean,
  waitForEditorTextAfterNormalization,
} from './project-structure-editor-sync'

interface ComposerSourceOpsResult {
  ok: true
  changedDocIds: string[]
  versions: Record<string, number>
  allocatedIds: Record<string, string>
}

interface OpenDocuments {
  getOpenDocument(docId: string): DocumentContainer | null | undefined
}

export function useDocumentMarkerNormalization(params: {
  projectId: string
  getCurrentDocumentId: () => string | null | undefined
  openDocs: OpenDocuments
  extractionsRef: MutableRefObject<DocExtraction[]>
  liveStateRef: MutableRefObject<LiveProjectStructureState>
  dirtyParagraphIdsRef: MutableRefObject<Set<string>>
}) {
  const {
    projectId,
    getCurrentDocumentId,
    openDocs,
    extractionsRef,
    liveStateRef,
    dirtyParagraphIdsRef,
  } = params
  const normalizationRequestRef = useRef<Promise<boolean> | null>(null)

  return useCallback(async (editorView: EditorView) => {
    const currentDocId = getCurrentDocumentId()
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

      const nextText = applyTextChanges(snapshot, changes)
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

      const allocatedChanges = applyAllocatedIdsToSourceChanges(
        changes,
        sourceOpResult.allocatedIds
      )
      const expectedNextText = applyTextChanges(snapshot, allocatedChanges)
      const nextSelectionHead = mapPositionThroughSourceChanges(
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
  }, [
    dirtyParagraphIdsRef,
    extractionsRef,
    getCurrentDocumentId,
    liveStateRef,
    openDocs,
    projectId,
  ])
}
