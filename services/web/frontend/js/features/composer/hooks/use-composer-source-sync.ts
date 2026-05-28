import { useEffect, useRef } from 'react'
import { useEditorManagerContext } from '@/features/ide-react/context/editor-manager-context'
import { useEditorOpenDocContext } from '@/features/ide-react/context/editor-open-doc-context'
import { useProjectStructureContext } from '@/features/block-structure'
import { useProjectBlocks } from '../context/project-blocks-context'
import type { ComposerDocument } from '../types/composer'
import {
  ComposerMutationError,
  type ComposerMutationErrorCode,
} from './composer-source-sync-errors'
import { useComposerSourceDocuments } from './use-composer-source-documents'
import {
  useComposerSourceMutations,
  type ComposerMutationResult,
  type ComposerSourceMutation,
} from './use-composer-source-mutations'
import { useComposerSourceMoves } from './use-composer-source-moves'

export { ComposerMutationError, type ComposerMutationErrorCode }
export type { ComposerMutationResult, ComposerSourceMutation }

export function useComposerSourceSync(document: ComposerDocument | null) {
  const { openDocWithId, openDocs } = useEditorManagerContext()
  const { currentDocument } = useEditorOpenDocContext()
  const { normalizeDocumentMarkers } = useProjectStructureContext()
  const { deleteSummaryInDoc } = useProjectBlocks()
  const currentDocumentRef = useRef(currentDocument)
  const composerDocumentRef = useRef(document)

  useEffect(() => {
    currentDocumentRef.current = currentDocument
  }, [currentDocument])

  useEffect(() => {
    composerDocumentRef.current = document
  }, [document])

  const {
    ensureSourceDocumentAccess,
    refreshVisibleSourceDocument,
    resolveLatestBlockSourceAccess,
    waitForDocsSaved,
  } = useComposerSourceDocuments({
    currentDocumentRef,
    openDocWithId,
    openDocs,
    normalizeDocumentMarkers,
  })

  const applyMutation = useComposerSourceMutations({
    composerDocumentRef,
    deleteSummaryInDoc,
    ensureSourceDocumentAccess,
    refreshVisibleSourceDocument,
    resolveLatestBlockSourceAccess,
    waitForDocsSaved,
  })

  const { applyMoveIntent } = useComposerSourceMoves({
    composerDocumentRef,
    ensureSourceDocumentAccess,
    refreshVisibleSourceDocument,
    waitForDocsSaved,
  })

  return {
    applyMutation,
    applyMoveIntent,
  }
}
