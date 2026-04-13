import { useCallback, useEffect, useMemo, useState } from 'react'
import getMeta from '@/utils/meta'
import { useProjectContext } from '@/shared/context/project-context'
import { useFileTreeData } from '@/shared/context/file-tree-data-context'
import {
  COMPOSER_INDEX_PATH,
  COMPOSER_MARKDOWN_PATH,
} from '../constants'

export function useComposerFiles(optimisticMarkdown?: string | null) {
  const { projectId } = useProjectContext()
  const { docs } = useFileTreeData()
  const [composerMarkdown, setComposerMarkdown] = useState<string | null>(
    optimisticMarkdown ?? null
  )
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [reloadToken, setReloadToken] = useState(0)

  const {
    composerMarkdownDocId,
    composerIndexDocId,
    composerMarkdownExists,
    composerIndexExists,
    composerFilesExist,
    hasAnyComposerFile,
  } = useMemo(() => {
    const composerMarkdownDoc = docs?.find(
      doc => doc.path === COMPOSER_MARKDOWN_PATH
    )
    const composerIndexDoc = docs?.find(doc => doc.path === COMPOSER_INDEX_PATH)

    return {
      composerMarkdownDocId: composerMarkdownDoc?.doc.id ?? null,
      composerIndexDocId: composerIndexDoc?.doc.id ?? null,
      composerMarkdownExists: Boolean(composerMarkdownDoc),
      composerIndexExists: Boolean(composerIndexDoc),
      composerFilesExist: Boolean(composerMarkdownDoc && composerIndexDoc),
      hasAnyComposerFile: Boolean(composerMarkdownDoc || composerIndexDoc),
    }
  }, [docs])

  useEffect(() => {
    if (optimisticMarkdown) {
      setComposerMarkdown(optimisticMarkdown)
    }
  }, [optimisticMarkdown])

  useEffect(() => {
    if (!composerMarkdownDocId) {
      if (!optimisticMarkdown) {
        setComposerMarkdown(null)
      }
      setLoading(false)
      setError(null)
      return
    }

    const abortController = new AbortController()

    setLoading(true)
    setError(null)

    fetch(`/project/${projectId}/doc/${composerMarkdownDocId}/download`, {
      method: 'GET',
      credentials: 'same-origin',
      headers: {
        Accept: 'text/plain',
        'X-Csrf-Token': getMeta('ol-csrfToken'),
      },
      signal: abortController.signal,
    })
      .then(async response => {
        if (!response.ok) {
          throw new Error(`Failed to load Composer document (${response.status})`)
        }
        return response.text()
      })
      .then(text => {
        setComposerMarkdown(text)
        setLoading(false)
      })
      .catch(caughtError => {
        if (abortController.signal.aborted) {
          return
        }

        setLoading(false)
        setError(
          caughtError instanceof Error
            ? caughtError.message
            : 'Failed to load Composer document.'
        )
      })

    return () => {
      abortController.abort()
    }
  }, [composerMarkdownDocId, optimisticMarkdown, projectId, reloadToken])

  const reloadComposerMarkdown = useCallback(() => {
    setReloadToken(token => token + 1)
  }, [])

  return {
    composerMarkdown,
    composerMarkdownDocId,
    composerIndexDocId,
    composerMarkdownExists,
    composerIndexExists,
    composerFilesExist,
    hasAnyComposerFile,
    loading,
    error,
    reloadComposerMarkdown,
  }
}
