import { useCallback, useEffect, useRef, useState } from 'react'
import { useLayoutContext } from '@/shared/context/layout-context'
import { createId } from '@/features/agent/utils/create-id'
import { dispatchComposerSummariesRefresh } from '@/features/composer/utils/composer-summary-events'
import { useEditorManagerContext } from '@/features/ide-react/context/editor-manager-context'
import { useFileTreeData } from '@/shared/context/file-tree-data-context'
import { findInTree } from '@/features/file-tree/util/find-in-tree'
import { rollbackAgentUpdate } from '../../services/api'
import type { LoadedUpdate } from '../../services/types/update'
import type { RestoreProjectResponse } from '../../services/types/restore-file'

type RollbackState = 'initial' | 'rollingBack' | 'rolledBack' | 'error'

function toError(error: unknown) {
  if (error instanceof Error) {
    return error
  }

  if (typeof error === 'string') {
    return new Error(error)
  }

  if (error && typeof error === 'object') {
    const message = (error as { message?: unknown }).message
    if (typeof message === 'string' && message.trim()) {
      return new Error(message)
    }

    try {
      return new Error(JSON.stringify(error))
    } catch {
      return new Error(String(error))
    }
  }

  return new Error(String(error))
}

function getAffectedPathnames(update: LoadedUpdate) {
  const pathnames = new Set(update.pathnames)

  for (const op of update.project_ops) {
    if (op.add) {
      pathnames.add(op.add.pathname)
    }
    if (op.remove) {
      pathnames.add(op.remove.pathname)
    }
    if (op.rename) {
      pathnames.add(op.rename.pathname)
      pathnames.add(op.rename.newPathname)
    }
  }

  return Array.from(pathnames)
}

function getAffectedSummaryParagraphIds(update: LoadedUpdate) {
  return Array.from(
    new Set(
      update.summary_ops
        ?.map(op => op.paragraphId)
        .filter((paragraphId): paragraphId is string => Boolean(paragraphId)) ??
        []
    )
  )
}

export function useRollbackAgentTurn() {
  const { restoreView } = useLayoutContext()
  const { openDocWithId, openFileWithId } = useEditorManagerContext()
  const { fileTreeData } = useFileTreeData()
  const [rollbackState, setRollbackState] =
    useState<RollbackState>('initial')
  const [rollbackError, setRollbackError] = useState<Error | null>(null)
  const [restoredEntities, setRestoredEntities] =
    useState<RestoreProjectResponse | null>(null)
  const [rollbackProjectId, setRollbackProjectId] = useState<string | null>(null)
  const [rollbackPathnames, setRollbackPathnames] = useState<string[]>([])
  const completingRollbackRef = useRef(false)

  const refreshComposerState = useCallback((projectId: string) => {
    dispatchComposerSummariesRefresh({
      projectId,
      resetComposerState: true,
    })
  }, [])

  useEffect(() => {
    if (
      rollbackState !== 'rollingBack' ||
      !rollbackProjectId ||
      !restoredEntities
    ) {
      return
    }

    const entity =
      restoredEntities.find(item => rollbackPathnames.includes(item.path)) ||
      restoredEntities.find(item => item.type === 'doc') ||
      restoredEntities[0]

    if (!entity) {
      refreshComposerState(rollbackProjectId)
      setRollbackState('rolledBack')
      restoreView()
      return
    }

    const result = findInTree(fileTreeData, entity.id)
    if (!result) {
      return
    }

    if (completingRollbackRef.current) {
      return
    }
    completingRollbackRef.current = true

    const finishRollback = async () => {
      try {
        refreshComposerState(rollbackProjectId)
        if (entity.type === 'doc') {
          await openDocWithId(entity.id)
        } else if (entity.type === 'file') {
          openFileWithId(entity.id)
        }

        setRollbackState('rolledBack')
        restoreView()
      } catch (error) {
        setRollbackState('error')
        setRollbackError(toError(error))
        completingRollbackRef.current = false
      }
    }

    void finishRollback()
  }, [
    fileTreeData,
    openDocWithId,
    openFileWithId,
    refreshComposerState,
    restoredEntities,
    restoreView,
    rollbackPathnames,
    rollbackProjectId,
    rollbackState,
  ])

  const rollbackAgentTurn = useCallback(
    async (projectId: string, update: LoadedUpdate) => {
      const origin = update.meta.origin
      if (origin?.kind !== 'agent-turn') {
        throw new Error('Only agent turn history records can be rolled back.')
      }

      setRollbackState('rollingBack')
      setRollbackError(null)
      setRestoredEntities(null)
      setRollbackProjectId(projectId)
      const affectedPathnames = getAffectedPathnames(update)
      const affectedSummaryParagraphIds = getAffectedSummaryParagraphIds(update)
      setRollbackPathnames(affectedPathnames)
      completingRollbackRef.current = false
      try {
        const rollbackOrigin = {
          kind: 'agent-rollback' as const,
          sessionId: origin.sessionId,
          turnId: origin.turnId,
          rollbackOfRunId: origin.runId,
          runId: createId('rollback'),
          timestamp: Date.now(),
          version: update.fromV,
        }

        const response = await rollbackAgentUpdate(projectId, {
          version: update.fromV,
          origin: rollbackOrigin,
          affectedPathnames,
          affectedSummaryParagraphIds,
        })
        refreshComposerState(projectId)
        setRestoredEntities(response)
      } catch (error) {
        setRollbackState('error')
        setRollbackError(toError(error))
        setRestoredEntities(null)
      }
    },
    [refreshComposerState]
  )

  return {
    rollbackAgentTurn,
    isRollingBack: rollbackState === 'rollingBack',
    rollbackError,
  }
}
