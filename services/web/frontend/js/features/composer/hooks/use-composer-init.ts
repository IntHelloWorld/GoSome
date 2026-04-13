import { useCallback, useMemo, useState } from 'react'
import { postJSON } from '@/infrastructure/fetch-json'
import { useProjectContext } from '@/shared/context/project-context'
import { useFileTreeData } from '@/shared/context/file-tree-data-context'
import { useProjectBlocks } from '../context/project-blocks-context'
import { serializeComposerDocument } from '../serializer/serialize-composer-document'
import { COMPOSER_INDEX_PATH, COMPOSER_MARKDOWN_PATH } from '../constants'

export function useComposerInit() {
  const { projectId } = useProjectContext()
  const { document, loading } = useProjectBlocks()
  const { docs } = useFileTreeData()
  const [initializing, setInitializing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [initialized, setInitialized] = useState(false)
  const [initializedMarkdown, setInitializedMarkdown] = useState<string | null>(
    null
  )

  const {
    composerMarkdownExists,
    composerIndexExists,
    composerFilesExist,
    hasAnyComposerFile,
  } = useMemo(() => {
    const paths = new Set(docs?.map(doc => doc.path) ?? [])
    const composerMarkdownExists = paths.has(COMPOSER_MARKDOWN_PATH)
    const composerIndexExists = paths.has(COMPOSER_INDEX_PATH)

    return {
      composerMarkdownExists,
      composerIndexExists,
      composerFilesExist:
        composerMarkdownExists && composerIndexExists,
      hasAnyComposerFile:
        composerMarkdownExists || composerIndexExists,
    }
  }, [docs])

  const initializeComposer = useCallback(async () => {
    if (initializing) {
      return
    }

    setInitializing(true)
    setError(null)
    setInitialized(false)

    try {
      if (loading) {
        throw new Error('Composer document is still loading.')
      }

      const composerMarkdown = serializeComposerDocument(document)

      await postJSON(`/project/${projectId}/composer/init`, {
        body: {
          composerMarkdown,
          composerIndex: document,
        },
      })

      setInitializedMarkdown(composerMarkdown)
      setInitialized(true)
    } catch (caughtError) {
      const message =
        caughtError instanceof Error
          ? caughtError.message
          : 'Failed to initialize Composer files.'
      setError(message)
    } finally {
      setInitializing(false)
    }
  }, [document, initializing, loading, projectId])

  const clearInitialized = useCallback(() => {
    setInitialized(false)
  }, [])

  const clearError = useCallback(() => {
    setError(null)
  }, [])

  return {
    composerMarkdownExists,
    composerIndexExists,
    hasAnyComposerFile,
    composerFilesExist,
    initializing,
    initialized,
    initializedMarkdown,
    error,
    initializeComposer,
    clearInitialized,
    clearError,
  }
}
