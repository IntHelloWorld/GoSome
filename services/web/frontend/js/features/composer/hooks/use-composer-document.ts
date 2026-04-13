import { useMemo } from 'react'
import type { ComposerDocument } from '../types/composer'
import { parseComposerMarkdown } from '../parser/parse-composer-markdown'
import {
  useComposerDocumentState,
  type ComposerDocumentState,
} from './use-composer-document-state'

export function useComposerDocument(
  composerMarkdown: string | null
): ComposerDocumentState {
  const parsed = useMemo(() => {
    if (composerMarkdown === null) return null
    return parseComposerMarkdown(composerMarkdown)
  }, [composerMarkdown])

  return useComposerDocumentState(parsed as ComposerDocument | null)
}
