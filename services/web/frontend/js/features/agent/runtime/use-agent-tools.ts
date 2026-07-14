import { useCallback, useEffect, useRef } from 'react'
import { useProjectContext } from '@/shared/context/project-context'
import { useEditorManagerContext } from '@/features/ide-react/context/editor-manager-context'
import { useEditorOpenDocContext } from '@/features/ide-react/context/editor-open-doc-context'
import { useFileTreeData } from '@/shared/context/file-tree-data-context'
import { useDetachCompileContext } from '@/shared/context/detach-compile-context'
import { useProjectBlocks } from '@/features/composer/context/project-blocks-context'
import { useComposerCommandsContext } from '@/features/composer/context/composer-commands-context'
import { FetchError, getJSON } from '@/infrastructure/fetch-json'
import type { Folder } from '@ol-types/folder'
import {
  createEntityInTree,
  deleteInTree,
} from '@/features/file-tree/util/mutate-in-tree'
import { handleOutputFiles } from '@/features/pdf-preview/util/output-files'
import { useProjectStructureContext } from '@/features/block-structure'
import { useFileTreePathContext } from '@/features/file-tree/contexts/file-tree-path'
import {
  COMPOSER_BLOCK_TYPE,
  getComposerIdentityId,
  isComposerSectionBlock,
  type ComposerBlock,
  type ComposerSyncStatus,
} from '@/features/composer/types/composer'
import { findEntityByPath } from '@/features/file-tree/util/path'
import type {
  AgentApplyPatchCall,
  AgentMode,
  AgentOperation,
  AgentOperationOrigin,
  AgentRollbackOperation,
  AgentRollbackOrigin,
  AgentToolCall,
  AgentTurnOrigin,
} from '../types/agent'
import { parseUnifiedPatch } from './apply-patch'
import { applyPatchCallTool } from './tools/apply-patch-call'
import { createDocTool } from './tools/create-doc'
import { deleteBlockTool } from './tools/delete-block'
import { deleteDocTool } from './tools/delete-doc'
import { editSummaryTool } from './tools/edit-summary'
import { insertBlockTool } from './tools/insert-block'
import { readSourceTool } from './tools/read-source'
import { rollbackOperationTool } from './tools/rollback'
import { searchSourceTool } from './tools/search-source'
import { ensureSourceDocumentAccess as ensureSourceDocumentAccessTool } from './tools/source-document-access'
import {
  createId,
  getLineNumberAtOffset,
  normalizePath,
  normalizeProjectPath,
} from './tools/source-utils'
import { formatWriterSourceAfterPatch } from './tools/format-writer-source'
import { loadAgentSkill } from '../skills/skill-registry'
import {
  agentFixableError,
  ERROR_TYPE,
  fatalAgentError,
} from './agent-errors'
import { signalWithTimeout } from '@/utils/abort-signal'
import {
  buildAgentVisualMessageContent,
  encodeAgentVisualAttachments,
  resolveAgentProjectVisualAttachments,
} from '../utils/visual-attachments'

type AgentSummarySyncStatus = Extract<
  ComposerSyncStatus,
  'synced' | 'source_stale'
>

const COMPILE_LOG_ERROR_ENTRY_LIMIT = 5
const COMPILE_LOG_WARNING_ENTRY_LIMIT = 5
const COMPILE_LOG_MESSAGE_LIMIT = 500
const MAX_ANALYZE_IMAGE_COUNT = 5
const MAX_RENDERED_PDF_IMAGE_DATA_URL_LENGTH = 4 * 1024 * 1024
const RENDERED_PDF_IMAGE_SCALE = 2
const SYNCTEX_SOURCE_LINE_PREVIEW_LENGTH = 120

type RenderedPdfImage = {
  path: string
  page: number
  width: number
  height: number
  dataUrl: string
  buildId: string
  editorId: string
}

type CompileArtifact = {
  buildId: string
  editorId: string
  clsiServerId?: string
  pdfUrl: string
  pageCount: number
}

type SourceBlockBoundaryLine = {
  lineNumber: number
  preview: string
}

type SyncTeXAttempt = SourceBlockBoundaryLine & {
  result: string
}

function truncateText(value: string, maxLength: number) {
  return value.length > maxLength ? `${value.slice(0, maxLength)}...` : value
}

function buildRenderedPdfImagePath(page: number) {
  return `compiled-pdf/page-${page}.png`
}

function summarizeRenderedPdfImage(image: RenderedPdfImage) {
  const { dataUrl: _dataUrl, ...summary } = image
  return summary
}

function resolveSourceRange(
  block: ComposerBlock,
  sourceLink: ComposerBlock['sourceLinks'][number] | undefined,
  textLength: number
) {
  if (block.type === COMPOSER_BLOCK_TYPE.FILE) {
    return {
      from: 0,
      to: textLength,
    }
  }

  const from = block.from ?? sourceLink?.from
  const to = block.to ?? sourceLink?.to
  if (typeof from !== 'number' || typeof to !== 'number') {
    return null
  }

  return { from, to }
}

function resolveSourceBlockRange(
  block: ComposerBlock,
  sourceLink: ComposerBlock['sourceLinks'][number] | undefined,
  blocksById: Record<string, ComposerBlock>,
  docId: string,
  textLength: number
) {
  if (!isComposerSectionBlock(block)) {
    return resolveSourceRange(block, sourceLink, textLength)
  }

  const from = block.from ?? sourceLink?.from
  if (typeof from !== 'number') {
    return null
  }

  const nextBoundaryFrom = Object.values(blocksById).reduce<number | null>(
    (nextFrom, candidate) => {
      if (
        candidate.id === block.id ||
        candidate.docId !== docId ||
        !isComposerSectionBlock(candidate) ||
        typeof candidate.from !== 'number' ||
        candidate.from <= from ||
        typeof candidate.sectionLevel !== 'number' ||
        typeof block.sectionLevel !== 'number' ||
        candidate.sectionLevel > block.sectionLevel
      ) {
        return nextFrom
      }

      return nextFrom === null || candidate.from < nextFrom
        ? candidate.from
        : nextFrom
    },
    null
  )

  return {
    from,
    to: nextBoundaryFrom ?? textLength,
  }
}

function isNonCommentSourceLine(line: string) {
  const trimmed = line.trim()
  return trimmed !== '' && !trimmed.startsWith('%')
}

function isPreferredSyncTeXSourceLine(line: string) {
  const trimmed = line.trim()
  return (
    isNonCommentSourceLine(line) &&
    !/^\\(?:begin|end)\b/.test(trimmed) &&
    !/^\\(?:centering|label)\b/.test(trimmed)
  )
}

function summarizeSourceLine(line: string) {
  const trimmed = line.trim()
  return trimmed.length > SYNCTEX_SOURCE_LINE_PREVIEW_LENGTH
    ? `${trimmed.slice(0, SYNCTEX_SOURCE_LINE_PREVIEW_LENGTH)}...`
    : trimmed
}

function getSourceBlockBoundaryLines(
  text: string,
  range: { from: number; to: number }
): SourceBlockBoundaryLine[] {
  const startLine = getLineNumberAtOffset(text, range.from)
  const lines = text
    .slice(range.from, range.to)
    .split('\n')
    .map((line, index) => ({
      line,
      lineNumber: startLine + index,
    }))
  const candidates = lines.filter(({ line }) =>
    isPreferredSyncTeXSourceLine(line)
  )
  const fallbackCandidates = candidates.length
    ? candidates
    : lines.filter(({ line }) => isNonCommentSourceLine(line))
  const boundaryCandidates = fallbackCandidates.length
    ? fallbackCandidates
    : [
        { line: '', lineNumber: startLine },
        {
          line: '',
          lineNumber: getLineNumberAtOffset(
            text,
            Math.max(range.from, range.to - 1)
          ),
        },
      ]

  return [
    boundaryCandidates[0]!,
    boundaryCandidates[boundaryCandidates.length - 1]!,
  ]
    .filter(
      (candidate, index, candidates) =>
        candidates.findIndex(
          other => other.lineNumber === candidate.lineNumber
        ) === index
    )
    .map(candidate => ({
      lineNumber: candidate.lineNumber,
      preview: summarizeSourceLine(candidate.line),
    }))
}

function buildContinuousPageRange(pages: number[]) {
  const minPage = Math.min(...pages)
  const maxPage = Math.max(...pages)
  const result = []
  for (let page = minPage; page <= maxPage; page += 1) {
    result.push(page)
  }
  return result
}

function summarizeSyncTeXError(error: unknown) {
  if (error instanceof FetchError) {
    const status = error.response?.status
    return status ? `request failed with HTTP ${status}` : error.message
  }

  return error instanceof Error ? error.message : 'request failed'
}

function buildSourceBlockSyncTeXFailureMessage({
  blockId,
  blockType,
  path,
  attempts,
}: {
  blockId: string
  blockType: string
  path: string
  attempts: SyncTeXAttempt[]
}) {
  const attemptText = attempts
    .map(
      attempt =>
        `L${attempt.lineNumber}${
          attempt.preview ? ` (${attempt.preview})` : ''
        }: ${attempt.result}`
    )
    .join('; ')
  return `SyncTeX could not locate PDF pages for block: ${blockId}. Source: ${path}; blockType: ${blockType}. Tried boundary content lines: ${attemptText || 'none'}. This usually means the selected lines do not emit SyncTeX positions, the block is a float whose boundary lines are not mapped, or the block source is not present in the latest compiled PDF. Try a narrower visible child block or inspect nearby rendered pages manually.`
}

function summarizeCompileEntry(entry: {
  level: string
  file?: string
  line?: number | string | null
  column?: number
  message?: string
  content?: string
}) {
  const line = typeof entry.line === 'number' ? entry.line : undefined
  const message = entry.message ?? entry.content ?? ''
  return {
    level: entry.level,
    ...(entry.file ? { file: entry.file } : {}),
    ...(line !== undefined ? { line } : {}),
    ...(entry.column !== undefined ? { column: entry.column } : {}),
    message: truncateText(message, COMPILE_LOG_MESSAGE_LIMIT),
  }
}

export function useAgentTools(agentMode: AgentMode) {
  const { projectId, projectSnapshot, project } = useProjectContext()
  const { dirname } = useFileTreePathContext()
  const { openDocs, openDocWithId } = useEditorManagerContext()
  const { currentDocument } = useEditorOpenDocContext()
  const compileContext = useDetachCompileContext()
  const {
    fileTreeData,
    dispatchCreateDoc,
    dispatchCreateFolder,
    dispatchDelete,
  } = useFileTreeData()
  const {
    blocksById,
    document: composerDocument,
    buildDocumentFromExtractions,
    saveParagraphSummary,
    saveParagraphSummaryForBlock,
    setParagraphSyncStatus,
    setAutomaticSummaryOrigin,
  } = useProjectBlocks()
  const { dispatchComposerCommand } = useComposerCommandsContext()
  const {
    refetch: refetchProjectStructure,
    invalidateLiveExtraction,
  } = useProjectStructureContext()
  const auditLogRef = useRef<AgentOperation[]>([])
  const currentTurnOriginRef = useRef<AgentTurnOrigin | null>(null)
  const fileTreeDataRef = useRef<Folder | undefined>(fileTreeData)
  const latestComposerDocumentRef = useRef(composerDocument)
  const currentTurnSummaryVersionsRef = useRef<Map<string, number | undefined>>(
    new Map()
  )
  const renderedPdfImagesRef = useRef(new Map<string, RenderedPdfImage>())
  const latestCompileArtifactRef = useRef<CompileArtifact | null>(null)
  const rootDocId = project?.rootDocId

  const invalidateRenderedPdfImages = useCallback(() => {
    latestCompileArtifactRef.current = null
    renderedPdfImagesRef.current.clear()
  }, [])

  useEffect(() => {
    fileTreeDataRef.current = fileTreeData
  }, [fileTreeData])

  useEffect(() => {
    latestComposerDocumentRef.current = composerDocument
  }, [composerDocument])

  const refreshCurrentTurnSummaryVersions = useCallback(() => {
    const versions = new Map<string, number | undefined>()
    for (const block of Object.values(
      latestComposerDocumentRef.current.blocks
    )) {
      if (block.type !== COMPOSER_BLOCK_TYPE.PARAGRAPH) {
        continue
      }

      const paragraphId = getComposerIdentityId(block, 'paragraph')
      if (paragraphId) {
        versions.set(paragraphId, block.summary.summaryVersion)
      }
    }
    currentTurnSummaryVersionsRef.current = versions
  }, [])

  const getCurrentTurnSummaryVersion = useCallback((block: ComposerBlock) => {
    if (block.type !== COMPOSER_BLOCK_TYPE.PARAGRAPH) {
      return undefined
    }

    const paragraphId = getComposerIdentityId(block, 'paragraph')
    if (!paragraphId) {
      return undefined
    }
    return currentTurnSummaryVersionsRef.current.has(paragraphId)
      ? currentTurnSummaryVersionsRef.current.get(paragraphId)
      : block.summary.summaryVersion
  }, [])

  const setCurrentTurnSummaryVersion = useCallback(
    (paragraphId: string, summaryVersion?: number) => {
      currentTurnSummaryVersionsRef.current.set(paragraphId, summaryVersion)
    },
    []
  )

  const getPatchAffectedSummaryParagraphIds = useCallback(
    (patch: { docId: string; from: number; to: number }) => {
      const latestComposerDocument = latestComposerDocumentRef.current
      return Object.values(latestComposerDocument.blocks)
        .filter(block => {
          if (
            block.type !== COMPOSER_BLOCK_TYPE.PARAGRAPH ||
            !block.summary.hasRecord
          ) {
            return false
          }

          const sourceLinks =
            block.sourceLinks.length > 0
              ? block.sourceLinks
              : [
                  {
                    docId: block.docId,
                    from: block.from,
                    to: block.to,
                  },
                ]

          return sourceLinks.some(link => {
            if (
              !link.docId ||
              link.docId !== patch.docId ||
              link.from === undefined ||
              link.to === undefined
            ) {
              return false
            }

            return patch.from <= link.to && patch.to >= link.from
          })
        })
        .map(block => getComposerIdentityId(block, 'paragraph'))
        .filter((paragraphId): paragraphId is string => !!paragraphId)
    },
    []
  )

  const markParagraphsSynced = useCallback(
    async (paragraphIds: string[], origin: AgentOperationOrigin) => {
      const savedSummaries = await Promise.all(
        paragraphIds.map(paragraphId =>
          setParagraphSyncStatus(paragraphId, 'synced', { origin })
        )
      )
      savedSummaries.forEach((summary, index) => {
        if (summary) {
          setCurrentTurnSummaryVersion(
            paragraphIds[index],
            summary.summaryVersion
          )
        }
      })
    },
    [setCurrentTurnSummaryVersion, setParagraphSyncStatus]
  )

  const beginAgentTurn = useCallback((origin: AgentTurnOrigin) => {
    currentTurnOriginRef.current = origin
    refreshCurrentTurnSummaryVersions()
    setAutomaticSummaryOrigin(origin)
  }, [refreshCurrentTurnSummaryVersions, setAutomaticSummaryOrigin])

  const endAgentTurn = useCallback(() => {
    currentTurnOriginRef.current = null
    currentTurnSummaryVersionsRef.current = new Map()
    setAutomaticSummaryOrigin(null)
  }, [setAutomaticSummaryOrigin])

  const requireCurrentTurnOrigin = useCallback(() => {
    const origin = currentTurnOriginRef.current
    if (!origin) {
      throw fatalAgentError(
        ERROR_TYPE.AGENT_STATE_CONFLICT,
        'Agent turn origin is not initialized.'
      )
    }
    return origin
  }, [])

  const addCurrentTurnOrigin = useCallback(
    <T extends AgentOperation>(operation: T): T => {
      const origin = requireCurrentTurnOrigin()
      return {
        ...operation,
        origin,
      }
    },
    [requireCurrentTurnOrigin]
  )

  const createRollbackOrigin = useCallback(
    (
      operation: AgentOperation,
      rollbackRunId = createId('run')
    ): AgentRollbackOrigin => {
      const origin = operation.origin
      if (!origin) {
        throw fatalAgentError(
          ERROR_TYPE.AGENT_STATE_CONFLICT,
          'Agent rollback requires an operation origin.'
        )
      }
      return {
        kind: 'agent-rollback',
        sessionId: origin.sessionId,
        turnId: origin.turnId,
        rollbackOfRunId: origin.runId,
        runId: rollbackRunId,
        timestamp: Date.now(),
      }
    },
    []
  )

  const resolveDocByPath = useCallback(
    (path: string) => {
      const normalized = normalizePath(path)
      const latestComposerDocument = latestComposerDocumentRef.current
      const sourceDocument = Object.values(
        latestComposerDocument.sourceDocuments
      ).find(document => normalizePath(document.path) === normalized)
      if (sourceDocument) {
        return { docId: sourceDocument.docId, path: normalized }
      }

      const latestFileTreeData = fileTreeDataRef.current
      if (!latestFileTreeData) {
        return null
      }

      const match = findEntityByPath(latestFileTreeData, normalized)
      return match?.type === 'doc'
        ? { docId: match.entity._id, path: normalized }
        : null
    },
    []
  )

  const refreshLatestComposerDocument = useCallback(async () => {
    invalidateLiveExtraction()
    const refreshedExtractions = await refetchProjectStructure(undefined, {
      fresh: true,
    })
    if (!refreshedExtractions) {
      return null
    }

    const refreshedDocument = buildDocumentFromExtractions(refreshedExtractions)
    latestComposerDocumentRef.current = refreshedDocument
    return refreshedDocument
  }, [
    buildDocumentFromExtractions,
    invalidateLiveExtraction,
    refetchProjectStructure,
  ])

  const loadPdfArtifactForCompileResult = useCallback(
    async (
      result: Awaited<ReturnType<typeof compileContext.runCompileForAgent>>
    ) => {
      const compileData = result.data
      if (compileData?.status !== 'success') {
        return null
      }

      const outputFiles = new Map()
      for (const outputFile of compileData.outputFiles ?? []) {
        outputFiles.set(outputFile.path, { ...outputFile })
      }

      const pdfFile = handleOutputFiles(outputFiles, projectId, compileData)
      if (!pdfFile) {
        invalidateRenderedPdfImages()
        return null
      }

      const { loadPdfDocumentFromUrl } = await import(
        '@/features/pdf-preview/util/pdf-js'
      )
      const pdf = await loadPdfDocumentFromUrl(pdfFile.pdfUrl).promise
      try {
        const artifact = {
          buildId: pdfFile.build,
          editorId: pdfFile.editorId,
          clsiServerId: compileData.clsiServerId,
          pdfUrl: pdfFile.pdfUrl,
          pageCount: pdf.numPages,
        }
        latestCompileArtifactRef.current = artifact
        renderedPdfImagesRef.current.clear()
        return artifact
      } finally {
        void pdf.destroy()
      }
    },
    [invalidateRenderedPdfImages, projectId]
  )

  const renderPdfImagesForPages = useCallback(
    async (artifact: CompileArtifact, pages: number[]) => {
      const { loadPdfDocumentFromUrl } = await import(
        '@/features/pdf-preview/util/pdf-js'
      )
      const pdf = await loadPdfDocumentFromUrl(artifact.pdfUrl).promise
      renderedPdfImagesRef.current.clear()
      try {
        const images: RenderedPdfImage[] = []
        for (const pageNumber of pages) {
          const page = await pdf.getPage(pageNumber)
          const viewport = page.getViewport({ scale: RENDERED_PDF_IMAGE_SCALE })
          const canvas = document.createElement('canvas')
          canvas.width = Math.ceil(viewport.width)
          canvas.height = Math.ceil(viewport.height)

          await page.render({
            canvasContext: canvas.getContext('2d')!,
            viewport,
          }).promise

          const dataUrl = canvas.toDataURL('image/png')
          if (dataUrl.length > MAX_RENDERED_PDF_IMAGE_DATA_URL_LENGTH) {
            throw new Error(
              `${buildRenderedPdfImagePath(pageNumber)} is ${dataUrl.length} bytes as a data URL; maximum is ${MAX_RENDERED_PDF_IMAGE_DATA_URL_LENGTH}.`
            )
          }

          const image = {
            path: buildRenderedPdfImagePath(pageNumber),
            page: pageNumber,
            width: canvas.width,
            height: canvas.height,
            dataUrl,
            buildId: artifact.buildId,
            editorId: artifact.editorId,
          }
          renderedPdfImagesRef.current.set(image.path, image)
          images.push(image)
        }

        return images.map(summarizeRenderedPdfImage)
      } finally {
        void pdf.destroy()
      }
    },
    []
  )

  const normalizeSyncTeXSourcePath = useCallback(
    (path: string) => {
      if (!rootDocId) {
        return path
      }
      const rootDocDirname = dirname(rootDocId)
      if (!rootDocDirname) {
        return path
      }
      if (path === rootDocDirname) {
        return `${rootDocDirname}/.`
      }
      const rootDocPrefix = `${rootDocDirname}/`
      return path.startsWith(rootDocPrefix)
        ? `${rootDocDirname}/.${path.slice(rootDocDirname.length)}`
        : path
    },
    [dirname, rootDocId]
  )

  const ensureSourceDocumentAccess = useCallback(
    (docId: string, path?: string) =>
      ensureSourceDocumentAccessTool(
        {
          currentDocument,
          openDocs,
        },
        docId,
        path
      ),
    [currentDocument, openDocs]
  )

  const saveAgentParagraphSummary = useCallback(
    async (
      block: ComposerBlock,
      nextSummary: string,
      options: {
        origin?: AgentOperationOrigin
        syncStatus: AgentSummarySyncStatus
        expectedVersion?: number
      }
    ) => {
      if (block.type !== COMPOSER_BLOCK_TYPE.PARAGRAPH) {
        throw agentFixableError(
          ERROR_TYPE.MODE_NOT_ALLOWED,
          'Only paragraph summaries can be edited in Writer.'
        )
      }

      const paragraphId = getComposerIdentityId(block, 'paragraph')
      if (!paragraphId) {
        throw agentFixableError(
          ERROR_TYPE.TARGET_NOT_FOUND,
          'Summary edit could not resolve the paragraph identity.'
        )
      }

      const savedSummary = await saveParagraphSummaryForBlock(
        block,
        nextSummary,
        {
          ...options,
          expectedVersion:
            options.expectedVersion ?? getCurrentTurnSummaryVersion(block),
        }
      )
      setCurrentTurnSummaryVersion(paragraphId, savedSummary.summaryVersion)

      const latestDocument = latestComposerDocumentRef.current
      if (latestDocument.blocks[block.id]) {
        latestComposerDocumentRef.current = {
          ...latestDocument,
          blocks: {
            ...latestDocument.blocks,
            [block.id]: {
              ...latestDocument.blocks[block.id],
              summary: {
                ...latestDocument.blocks[block.id].summary,
                text: nextSummary.trim(),
                hasRecord: true,
                status: 'completed',
                summaryVersion: savedSummary.summaryVersion,
                errorTarget: undefined,
                streamingText: undefined,
                activityText: undefined,
              },
              syncStatus: options.syncStatus,
            } as ComposerBlock,
          },
        }
      }
    },
    [
      getCurrentTurnSummaryVersion,
      saveParagraphSummaryForBlock,
      setCurrentTurnSummaryVersion,
    ]
  )

  const dispatchLatestComposerCommand = useCallback(
    async (command: Parameters<typeof dispatchComposerCommand>[0]) => {
      const result = await dispatchComposerCommand({
        ...command,
        origin: requireCurrentTurnOrigin(),
      })
      if (result.ok && result.document) {
        latestComposerDocumentRef.current = result.document
      }
      return result
    },
    [dispatchComposerCommand, requireCurrentTurnOrigin]
  )

  const runToolCall = useCallback(
    async (
      toolCall: AgentToolCall,
      options: {
        preview?: boolean
        summarySyncStatus?: AgentSummarySyncStatus
        signal?: AbortSignal
      } = {}
    ) => {
      if (toolCall.name === 'loadSkill') {
        const name = String(toolCall.input.name ?? '').trim()
        if (!name) {
          throw agentFixableError(
            ERROR_TYPE.INVALID_TOOL_INPUT,
            'loadSkill requires name.'
          )
        }

        try {
          return loadAgentSkill(name)
        } catch (error) {
          throw agentFixableError(
            ERROR_TYPE.INVALID_TOOL_INPUT,
            error instanceof Error ? error.message : `Unknown Agent skill: ${name}`
          )
        }
      }

      if (
        toolCall.name === 'editSummary' &&
        (agentMode === 'reader' || agentMode === 'compile')
      ) {
        throw agentFixableError(
          ERROR_TYPE.MODE_NOT_ALLOWED,
          'Only Writer and Composer modes can edit Composer summaries.'
        )
      }

      if (
        (toolCall.name === 'insertBlock' || toolCall.name === 'deleteBlock') &&
        agentMode !== 'composer'
      ) {
        throw agentFixableError(
          ERROR_TYPE.MODE_NOT_ALLOWED,
          'Only Composer mode can insert or delete Composer blocks.'
        )
      }

      if (toolCall.name === 'createDoc' && agentMode === 'reader') {
        throw agentFixableError(
          ERROR_TYPE.MODE_NOT_ALLOWED,
          'Reader mode cannot create project files.'
        )
      }

      if (toolCall.name === 'deleteDoc' && agentMode !== 'writer') {
        throw agentFixableError(
          ERROR_TYPE.MODE_NOT_ALLOWED,
          'Only Writer mode can delete project files.'
        )
      }

      if (toolCall.name === 'compileLatex' && agentMode !== 'compile') {
        throw agentFixableError(
          ERROR_TYPE.MODE_NOT_ALLOWED,
          'Only Compile mode can compile LaTeX.'
        )
      }

      if (
        (toolCall.name === 'renderPdfImages' ||
          toolCall.name === 'analyzeImages' ||
          toolCall.name === 'locatePdfPagesForSourceBlock') &&
        agentMode !== 'compile'
      ) {
        throw agentFixableError(
          ERROR_TYPE.MODE_NOT_ALLOWED,
          'Only Compile mode can inspect rendered PDF images.'
        )
      }

      if (toolCall.name === 'analyzeProjectImages' && agentMode === 'compile') {
        throw agentFixableError(
          ERROR_TYPE.MODE_NOT_ALLOWED,
          'Compile mode must use renderPdfImages and analyzeImages.'
        )
      }

      if (toolCall.name === 'readSource') {
        const latestComposerDocument = latestComposerDocumentRef.current
        return await readSourceTool(toolCall, {
          blocksById: latestComposerDocument.blocks,
          sourceDocuments: latestComposerDocument.sourceDocuments,
          openDocs,
          projectSnapshot,
        })
      }

      if (toolCall.name === 'searchSource') {
        const latestComposerDocument = latestComposerDocumentRef.current
        const query = String(toolCall.input.query ?? '')
        if (!query.trim()) {
          throw agentFixableError(
            ERROR_TYPE.INVALID_TOOL_INPUT,
            'searchSource requires query.'
          )
        }
        return await searchSourceTool(
          query,
          {
            maxResults:
              typeof toolCall.input.maxResults === 'number'
                ? toolCall.input.maxResults
                : undefined,
          },
          {
            blocksById: latestComposerDocument.blocks,
            sourceDocuments: latestComposerDocument.sourceDocuments,
            openDocs,
            projectSnapshot,
          }
        )
      }

      if (toolCall.name === 'editSummary') {
        const latestComposerDocument = latestComposerDocumentRef.current
        const origin = requireCurrentTurnOrigin()
        const summarySyncStatus: AgentSummarySyncStatus =
          options.summarySyncStatus ??
          (agentMode === 'composer' ? 'source_stale' : 'synced')
        const blockId =
          typeof toolCall.input.blockId === 'string'
            ? toolCall.input.blockId
            : ''
        const block = latestComposerDocument.blocks[blockId]
        const expectedVersion = block
          ? getCurrentTurnSummaryVersion(block)
          : undefined
        const result = await editSummaryTool(
          toolCall,
          {
            blocksById: latestComposerDocument.blocks,
            saveParagraphSummary,
            saveParagraphSummaryForBlock: saveAgentParagraphSummary,
            summarySyncStatus,
            createOperationId: () => createId('op'),
            origin,
          },
          options.preview ? 'preview' : 'apply'
        )
        const operation = result.operation
        if (operation.type === 'update-summary') {
          operation.expectedVersion = expectedVersion
        }
        if (!options.preview) {
          auditLogRef.current = [...auditLogRef.current, operation]
        }
        return { ...result, operation }
      }

      if (toolCall.name === 'createDoc') {
        const latestFileTreeData = fileTreeDataRef.current
        if (!latestFileTreeData) {
          throw fatalAgentError(
            ERROR_TYPE.AGENT_STATE_CONFLICT,
            'File tree is not ready.'
          )
        }
        const result = await createDocTool(toolCall, {
          projectId,
          fileTreeData: latestFileTreeData,
          createOperationId: () => createId('op'),
          getOrigin: requireCurrentTurnOrigin,
        })
        const operation = addCurrentTurnOrigin(result.operation)
        invalidateRenderedPdfImages()
        let nextFileTreeData = latestFileTreeData
        for (const createdFolder of result.createdFolders) {
          dispatchCreateFolder(
            createdFolder.parentFolderId,
            createdFolder.folder
          )
          nextFileTreeData = createEntityInTree(
            nextFileTreeData,
            createdFolder.parentFolderId,
            {
              ...createdFolder.folder,
              type: 'folder',
            }
          )
        }
        dispatchCreateDoc(result.parentFolderId, result.doc)
        fileTreeDataRef.current = createEntityInTree(
          nextFileTreeData,
          result.parentFolderId,
          {
            ...result.doc,
            type: 'doc',
          }
        )
        await refreshLatestComposerDocument()
        auditLogRef.current = [...auditLogRef.current, operation]
        return { ...result, operation }
      }

      if (toolCall.name === 'deleteDoc') {
        const latestFileTreeData = fileTreeDataRef.current
        if (!latestFileTreeData) {
          throw fatalAgentError(
            ERROR_TYPE.AGENT_STATE_CONFLICT,
            'File tree is not ready.'
          )
        }
        const result = await deleteDocTool(toolCall, {
          projectId,
          fileTreeData: latestFileTreeData,
          createOperationId: () => createId('op'),
          getOrigin: requireCurrentTurnOrigin,
        })
        const operation = addCurrentTurnOrigin(result.operation)
        invalidateRenderedPdfImages()
        dispatchDelete(result.docId)
        fileTreeDataRef.current = deleteInTree(
          latestFileTreeData,
          result.docId
        )
        await refreshLatestComposerDocument()
        auditLogRef.current = [...auditLogRef.current, operation]
        return { ...result, operation }
      }

      if (toolCall.name === 'compileLatex') {
        invalidateRenderedPdfImages()
        const stopOnFirstError =
          typeof toolCall.input.stopOnFirstError === 'boolean'
            ? toolCall.input.stopOnFirstError
            : undefined
        const result = await compileContext.runCompileForAgent(
          stopOnFirstError === undefined ? {} : { stopOnFirstError }
        )
        const entries = [
          ...result.logEntries.errors
            .slice(0, COMPILE_LOG_ERROR_ENTRY_LIMIT)
            .map(summarizeCompileEntry),
          ...result.logEntries.warnings
            .slice(0, COMPILE_LOG_WARNING_ENTRY_LIMIT)
            .map(summarizeCompileEntry),
        ]
        const output = {
          status: result.data?.status ?? result.status ?? 'error',
          pdfGenerated: Boolean(
            result.data?.status === 'success' &&
              result.data.outputFiles?.some(file => file.path === 'output.pdf')
          ),
          errorCount: result.logEntries.errors.length,
          warningCount: result.logEntries.warnings.length,
          typesettingCount: result.logEntries.typesetting.length,
          entries,
          stoppedOnFirstError:
            (result.data?.status ?? result.status) === 'stopped-on-first-error',
        }

        if (!output.pdfGenerated) {
          return output
        }

        try {
          const artifact = await loadPdfArtifactForCompileResult(result)
          return artifact
            ? { ...output, pdfPageCount: artifact.pageCount }
            : output
        } catch (error) {
          invalidateRenderedPdfImages()
          return {
            ...output,
            pdfPageCountError: {
              status: 'failed' as const,
              message:
                error instanceof Error
                  ? error.message
                  : 'PDF page count loading failed.',
            },
          }
        }
      }

      if (toolCall.name === 'renderPdfImages') {
        const artifact = latestCompileArtifactRef.current
        if (!artifact) {
          throw agentFixableError(
            ERROR_TYPE.AGENT_STATE_CONFLICT,
            'No successful compiled PDF is available. Call compileLatex first.'
          )
        }

        if (!Array.isArray(toolCall.input.pages)) {
          throw agentFixableError(
            ERROR_TYPE.INVALID_TOOL_INPUT,
            'renderPdfImages requires pages.'
          )
        }

        const pages: number[] = []
        const seenPages = new Set<number>()
        for (const page of toolCall.input.pages) {
          if (!Number.isInteger(page) || page < 1) {
            throw agentFixableError(
              ERROR_TYPE.INVALID_TOOL_INPUT,
              'renderPdfImages pages must be positive integers.'
            )
          }
          if (page > artifact.pageCount) {
            throw agentFixableError(
              ERROR_TYPE.INVALID_TOOL_INPUT,
              `PDF has ${artifact.pageCount} pages; page ${page} is out of range.`
            )
          }
          if (!seenPages.has(page)) {
            pages.push(page)
            seenPages.add(page)
          }
        }

        if (pages.length === 0) {
          throw agentFixableError(
            ERROR_TYPE.INVALID_TOOL_INPUT,
            'renderPdfImages requires at least one page.'
          )
        }
        if (pages.length > MAX_ANALYZE_IMAGE_COUNT) {
          throw agentFixableError(
            ERROR_TYPE.INVALID_TOOL_INPUT,
            `renderPdfImages accepts at most ${MAX_ANALYZE_IMAGE_COUNT} pages.`
          )
        }

        try {
          const images = await renderPdfImagesForPages(artifact, pages)
          return {
            status: 'completed',
            images,
          }
        } catch (error) {
          renderedPdfImagesRef.current.clear()
          throw agentFixableError(
            ERROR_TYPE.AGENT_STATE_CONFLICT,
            error instanceof Error ? error.message : 'PDF image rendering failed.'
          )
        }
      }

      if (toolCall.name === 'analyzeImages') {
        if (!Array.isArray(toolCall.input.paths)) {
          throw agentFixableError(
            ERROR_TYPE.INVALID_TOOL_INPUT,
            'analyzeImages requires paths.'
          )
        }
        const paths = toolCall.input.paths.filter(
          (path): path is string => typeof path === 'string' && path.trim() !== ''
        )
        if (paths.length === 0) {
          throw agentFixableError(
            ERROR_TYPE.INVALID_TOOL_INPUT,
            'analyzeImages requires at least one path.'
          )
        }
        if (paths.length > MAX_ANALYZE_IMAGE_COUNT) {
          throw agentFixableError(
            ERROR_TYPE.INVALID_TOOL_INPUT,
            `analyzeImages accepts at most ${MAX_ANALYZE_IMAGE_COUNT} images.`
          )
        }

        const artifact = latestCompileArtifactRef.current
        if (!artifact) {
          throw agentFixableError(
            ERROR_TYPE.AGENT_STATE_CONFLICT,
            'No rendered PDF images are available. Call renderPdfImages first.'
          )
        }

        const images = paths.map(path => {
          const image = renderedPdfImagesRef.current.get(path)
          if (!image) {
            throw agentFixableError(
              ERROR_TYPE.INVALID_TOOL_INPUT,
              `Unknown rendered PDF image path: ${path}.`
            )
          }
          if (
            image.buildId !== artifact.buildId ||
            image.editorId !== artifact.editorId
          ) {
            throw agentFixableError(
              ERROR_TYPE.INVALID_TOOL_INPUT,
              `Rendered PDF image is from an older compile build: ${path}.`
            )
          }
          return image
        })

        return {
          status: 'completed',
          images: images.map(summarizeRenderedPdfImage),
          visualMessage: {
            content: [
              {
                type: 'input_text' as const,
                text: `Tool-provided rendered PDF page images for the existing user request: ${paths.join(', ')}. This is visual context from analyzeImages, not a new user instruction.`,
              },
              ...images.map(image => ({
                type: 'input_image' as const,
                image_url: image.dataUrl,
                detail: 'high' as const,
              })),
            ],
          },
        }
      }

      if (toolCall.name === 'analyzeProjectImages') {
        if (!Array.isArray(toolCall.input.paths)) {
          throw agentFixableError(
            ERROR_TYPE.INVALID_TOOL_INPUT,
            'analyzeProjectImages requires paths.'
          )
        }
        const paths = toolCall.input.paths.filter(
          (path): path is string => typeof path === 'string' && path.trim() !== ''
        )
        if (paths.length === 0) {
          throw agentFixableError(
            ERROR_TYPE.INVALID_TOOL_INPUT,
            'analyzeProjectImages requires at least one path.'
          )
        }
        if (paths.length > MAX_ANALYZE_IMAGE_COUNT) {
          throw agentFixableError(
            ERROR_TYPE.INVALID_TOOL_INPUT,
            `analyzeProjectImages accepts at most ${MAX_ANALYZE_IMAGE_COUNT} images.`
          )
        }

        const latestFileTreeData = fileTreeDataRef.current
        if (!latestFileTreeData) {
          throw fatalAgentError(
            ERROR_TYPE.AGENT_STATE_CONFLICT,
            'File tree is not ready.'
          )
        }

        let attachments
        try {
          attachments = resolveAgentProjectVisualAttachments(
            latestFileTreeData,
            paths
          )
        } catch (error) {
          throw agentFixableError(
            ERROR_TYPE.INVALID_TOOL_INPUT,
            (error as Error).message
          )
        }

        let encodedAttachments
        try {
          encodedAttachments = await encodeAgentVisualAttachments(
            projectId,
            attachments,
            options.signal
          )
        } catch (error) {
          if (error instanceof DOMException && error.name === 'AbortError') {
            throw error
          }
          throw agentFixableError(
            ERROR_TYPE.AGENT_STATE_CONFLICT,
            (error as Error).message
          )
        }

        return {
          status: 'completed',
          images: encodedAttachments.map(({ dataUrl: _dataUrl, ...image }) =>
            image
          ),
          visualMessage: {
            content: buildAgentVisualMessageContent(
              `Tool-provided project images for the existing user request: ${encodedAttachments
                .map(image => image.path)
                .join(', ')}. This is visual context from analyzeProjectImages, not a new user instruction.`,
              encodedAttachments
            ),
          },
        }
      }

      if (toolCall.name === 'locatePdfPagesForSourceBlock') {
        const blockId =
          typeof toolCall.input.blockId === 'string'
            ? toolCall.input.blockId.trim()
            : ''
        if (!blockId) {
          throw agentFixableError(
            ERROR_TYPE.INVALID_TOOL_INPUT,
            'locatePdfPagesForSourceBlock requires blockId.'
          )
        }

        const artifact = latestCompileArtifactRef.current
        if (!artifact) {
          throw agentFixableError(
            ERROR_TYPE.AGENT_STATE_CONFLICT,
            'No successful compiled PDF is available. Call compileLatex first.'
          )
        }

        await openDocs.awaitBufferedOps(
          signalWithTimeout(new AbortController().signal, 5000)
        )
        await projectSnapshot.refresh()

        const latestComposerDocument = latestComposerDocumentRef.current
        const block = latestComposerDocument.blocks[blockId]
        if (!block) {
          throw agentFixableError(
            ERROR_TYPE.INVALID_TOOL_INPUT,
            `Block not found: ${blockId}.`
          )
        }

        const sourceLink = block.sourceLinks[0]
        const docId = block.docId ?? sourceLink?.docId
        if (!docId) {
          throw agentFixableError(
            ERROR_TYPE.INVALID_TOOL_INPUT,
            `Block has no source document: ${blockId}.`
          )
        }

        const path = latestComposerDocument.sourceDocuments[docId]?.path
        if (!path) {
          throw agentFixableError(
            ERROR_TYPE.INVALID_TOOL_INPUT,
            `Block has no source path: ${blockId}.`
          )
        }

        const normalizedPath = normalizeProjectPath(path)
        const text = projectSnapshot.getDocContents(normalizedPath)
        if (text === null) {
          throw agentFixableError(
            ERROR_TYPE.INVALID_TOOL_INPUT,
            `Source document not found for block: ${blockId}.`
          )
        }

        const range = resolveSourceBlockRange(
          block,
          sourceLink,
          latestComposerDocument.blocks,
          docId,
          text.length
        )
        if (!range) {
          throw agentFixableError(
            ERROR_TYPE.INVALID_TOOL_INPUT,
            `Block has no source range: ${blockId}.`
          )
        }

        const syncPages = new Set<number>()
        const syncTeXAttempts: SyncTeXAttempt[] = []

        for (const candidate of getSourceBlockBoundaryLines(text, range)) {
          const params = new URLSearchParams({
            file: normalizeSyncTeXSourcePath(normalizedPath),
            line: String(candidate.lineNumber),
            column: '0',
            editorId: artifact.editorId,
            buildId: artifact.buildId,
          })
          if (artifact.clsiServerId) {
            params.set('clsiserverid', artifact.clsiServerId)
          }

          let data: { pdf?: Array<{ page?: number }> }
          try {
            data = await getJSON<{ pdf?: Array<{ page?: number }> }>(
              `/project/${projectId}/sync/code?${params.toString()}`
            )
          } catch (error) {
            syncTeXAttempts.push({
              ...candidate,
              result: summarizeSyncTeXError(error),
            })
            continue
          }

          let linePageCount = 0
          for (const highlight of data.pdf ?? []) {
            const page = highlight.page
            if (typeof page === 'number' && Number.isInteger(page) && page > 0) {
              syncPages.add(page)
              linePageCount += 1
            }
          }
          syncTeXAttempts.push({
            ...candidate,
            result:
              linePageCount > 0
                ? `matched ${linePageCount} PDF highlight${linePageCount === 1 ? '' : 's'}`
                : 'returned no PDF highlights',
          })
        }

        if (syncPages.size === 0) {
          throw agentFixableError(
            ERROR_TYPE.INVALID_TOOL_INPUT,
            buildSourceBlockSyncTeXFailureMessage({
              blockId,
              blockType: block.type,
              path: normalizedPath,
              attempts: syncTeXAttempts,
            })
          )
        }

        const pages = buildContinuousPageRange([...syncPages])
        if (pages.length > MAX_ANALYZE_IMAGE_COUNT) {
          throw agentFixableError(
            ERROR_TYPE.INVALID_TOOL_INPUT,
            `Block spans ${pages.length} PDF pages; renderPdfImages accepts at most ${MAX_ANALYZE_IMAGE_COUNT}. Use a narrower block.`
          )
        }

        return {
          status: 'completed',
          pages,
        }
      }

      if (toolCall.name === 'insertBlock') {
        const latestComposerDocument = latestComposerDocumentRef.current
        const result = await insertBlockTool(toolCall, {
          blocksById: latestComposerDocument.blocks,
          sourceDocuments: latestComposerDocument.sourceDocuments,
          resolveDocByPath,
          dispatchComposerCommand: dispatchLatestComposerCommand,
          createOperationId: () => createId('op'),
        })
        const operation = addCurrentTurnOrigin(result.operation)
        invalidateRenderedPdfImages()
        auditLogRef.current = [...auditLogRef.current, operation]
        return { ...result, operation }
      }

      if (toolCall.name === 'deleteBlock') {
        const latestComposerDocument = latestComposerDocumentRef.current
        const result = await deleteBlockTool(toolCall, {
          blocksById: latestComposerDocument.blocks,
          sourceDocuments: latestComposerDocument.sourceDocuments,
          resolveDocByPath,
          dispatchComposerCommand: dispatchLatestComposerCommand,
          createOperationId: () => createId('op'),
        })
        const operation = addCurrentTurnOrigin(result.operation)
        const deletedDoc = result.operation.resources.find(
          (
            resource
          ): resource is Extract<
            AgentOperation['resources'][number],
            { kind: 'doc' }
          > => resource.kind === 'doc'
        )
        const deletedDocId = deletedDoc?.id
        if (deletedDocId && fileTreeDataRef.current) {
          dispatchDelete(deletedDocId)
          fileTreeDataRef.current = deleteInTree(
            fileTreeDataRef.current,
            deletedDocId
          )
        }
        invalidateRenderedPdfImages()
        auditLogRef.current = [...auditLogRef.current, operation]
        return { ...result, operation }
      }

      throw agentFixableError(
        ERROR_TYPE.INVALID_TOOL_INPUT,
        `Unsupported tool: ${toolCall.name}`
      )
    },
    [
      addCurrentTurnOrigin,
      agentMode,
      dispatchLatestComposerCommand,
      dispatchCreateDoc,
      dispatchCreateFolder,
      dispatchDelete,
      compileContext,
      getCurrentTurnSummaryVersion,
      invalidateRenderedPdfImages,
      loadPdfArtifactForCompileResult,
      normalizeSyncTeXSourcePath,
      renderPdfImagesForPages,
      refreshLatestComposerDocument,
      openDocs,
      projectId,
      projectSnapshot,
      resolveDocByPath,
      saveAgentParagraphSummary,
      saveParagraphSummary,
    ]
  )

  const applyPatchCall = useCallback(
    async (
      call: AgentApplyPatchCall,
      options: { preview?: boolean } = {}
    ): Promise<AgentOperation> => {
      if (agentMode !== 'writer' && agentMode !== 'compile') {
        throw agentFixableError(
          ERROR_TYPE.MODE_NOT_ALLOWED,
          'Only Writer and Compile modes can edit LaTeX source.'
        )
      }

      const origin = requireCurrentTurnOrigin()
      const operation = await applyPatchCallTool(
        call,
        {
          resolveDocByPath,
          ensureSourceDocumentAccess,
          createOperationId: () => createId('op'),
        },
        origin,
        options.preview ? 'preview' : 'apply'
      )
      const operationWithOrigin = addCurrentTurnOrigin(
        operation.type === 'patch-doc' && agentMode === 'writer'
          ? {
              ...operation,
              paragraphSyncStatus: 'synced' as const,
            }
          : operation
      )
      if (!options.preview) {
        invalidateRenderedPdfImages()
        const syncedParagraphIds =
          operationWithOrigin.type === 'patch-doc' &&
          operationWithOrigin.paragraphSyncStatus === 'synced'
            ? getPatchAffectedSummaryParagraphIds(operationWithOrigin)
            : []
        const normalizedBlocks = await formatWriterSourceAfterPatch(operationWithOrigin, {
          projectId,
          refreshCurrentDocument: async (docId, offset) => {
            if (currentDocument?.doc_id !== docId) {
              return
            }
            await openDocWithId(docId, {
              gotoOffset: offset,
              forceReopen: true,
            })
          },
          refreshComposerDocument: refreshLatestComposerDocument,
        })
        if (normalizedBlocks.length > 0) {
          operationWithOrigin.normalizedBlocks = normalizedBlocks
        }
        await markParagraphsSynced(syncedParagraphIds, origin)
        auditLogRef.current = [...auditLogRef.current, operationWithOrigin]
      }
      return operationWithOrigin
    },
    [
      agentMode,
      addCurrentTurnOrigin,
      ensureSourceDocumentAccess,
      currentDocument,
      getPatchAffectedSummaryParagraphIds,
      invalidateRenderedPdfImages,
      markParagraphsSynced,
      requireCurrentTurnOrigin,
      openDocWithId,
      projectId,
      refreshLatestComposerDocument,
      resolveDocByPath,
    ]
  )

  const applyReviewedOperation = useCallback(
    async (operation: AgentOperation) => {
      if (
        (operation.type !== 'patch-doc' &&
          operation.type !== 'update-summary') ||
        !operation.rollback
      ) {
        throw fatalAgentError(
          ERROR_TYPE.REVIEW_CONFLICT,
          `Unsupported reviewed operation: ${operation.type}`
        )
      }
      if (!operation.origin) {
        throw fatalAgentError(
          ERROR_TYPE.REVIEW_CONFLICT,
          'Reviewed Agent operation is missing its turn origin.'
        )
      }

      if (operation.type === 'update-summary') {
        const block = latestComposerDocumentRef.current.blocks[operation.blockId]
        const rollback = operation.rollback
        if (!block || rollback.type !== 'update-summary') {
          throw fatalAgentError(
            ERROR_TYPE.REVIEW_CONFLICT,
            'Reviewed Agent summary operation is no longer valid.'
          )
        }
        if (block.summary.text !== rollback.beforeSummary) {
          throw agentFixableError(
            ERROR_TYPE.SUMMARY_VERSION_CONFLICT,
            'The Composer summary context changed before this summary edit could apply.'
          )
        }

        await saveAgentParagraphSummary(block, operation.summary, {
          origin: operation.origin,
          syncStatus: operation.syncStatus,
          expectedVersion: operation.expectedVersion,
        })
        auditLogRef.current = [...auditLogRef.current, operation]
        return
      }

      const rollback = operation.rollback
      if (rollback.type !== 'patch-doc') {
        throw fatalAgentError(
          ERROR_TYPE.REVIEW_CONFLICT,
          'Reviewed Agent patch operation is no longer valid.'
        )
      }
      const access = await ensureSourceDocumentAccess(
        operation.docId,
        operation.path
      )
      const index = access.text.indexOf(rollback.beforeText)
      if (index === -1) {
        throw agentFixableError(
          ERROR_TYPE.SOURCE_VERSION_CONFLICT,
          'Patch could not be applied because the document changed.'
        )
      }

      const appliedPatchRange = {
        docId: operation.docId,
        from: index,
        to: index + rollback.beforeText.length,
      }
      const syncedParagraphIds =
        operation.paragraphSyncStatus === 'synced'
          ? getPatchAffectedSummaryParagraphIds(appliedPatchRange)
          : []
      const operationAtAppliedRange = {
        ...operation,
        ...appliedPatchRange,
      }

      const nextText =
        access.text.slice(0, index) +
        rollback.afterText +
        access.text.slice(index + rollback.beforeText.length)

      setAutomaticSummaryOrigin(operation.origin)
      try {
        await access.applyFullText(nextText, { origin: operation.origin })
        invalidateRenderedPdfImages()
        const normalizedBlocks = await formatWriterSourceAfterPatch(
          operationAtAppliedRange,
          {
            projectId,
            refreshCurrentDocument: async (docId, offset) => {
              if (currentDocument?.doc_id !== docId) {
                return
              }
              await openDocWithId(docId, {
                gotoOffset: offset,
                forceReopen: true,
              })
            },
            refreshComposerDocument: refreshLatestComposerDocument,
          }
        )
        if (normalizedBlocks.length > 0) {
          operation.normalizedBlocks = normalizedBlocks
        }
        await markParagraphsSynced(syncedParagraphIds, operation.origin)
      } finally {
        setAutomaticSummaryOrigin(null)
      }
      auditLogRef.current = [...auditLogRef.current, operation]
    },
    [
      currentDocument,
      ensureSourceDocumentAccess,
      getPatchAffectedSummaryParagraphIds,
      invalidateRenderedPdfImages,
      markParagraphsSynced,
      openDocWithId,
      projectId,
      refreshLatestComposerDocument,
      saveAgentParagraphSummary,
      setAutomaticSummaryOrigin,
    ]
  )

  const rollbackOperation = useCallback(
    async (
      operation: AgentOperation,
      rollback: AgentRollbackOperation,
      rollbackRunId?: string
    ) => {
      const rollbackOrigin = createRollbackOrigin(operation, rollbackRunId)
      setAutomaticSummaryOrigin(rollbackOrigin)
      let appliedRange:
        | { docId: string; from: number; to: number }
        | undefined
      try {
        const result = await rollbackOperationTool(
          rollback,
          {
            blocksById,
            saveParagraphSummary,
            ensureSourceDocumentAccess,
          },
          rollbackOrigin
        )
        appliedRange = result.appliedRange
      } finally {
        setAutomaticSummaryOrigin(null)
      }
      if (rollback.type === 'patch-doc') {
        invalidateRenderedPdfImages()
        if (
          operation.type === 'patch-doc' &&
          operation.paragraphSyncStatus === 'synced' &&
          appliedRange
        ) {
          await markParagraphsSynced(
            getPatchAffectedSummaryParagraphIds(appliedRange),
            rollbackOrigin
          )
        }
      }
    },
    [
      blocksById,
      createRollbackOrigin,
      ensureSourceDocumentAccess,
      getPatchAffectedSummaryParagraphIds,
      invalidateRenderedPdfImages,
      markParagraphsSynced,
      saveParagraphSummary,
      setAutomaticSummaryOrigin,
    ]
  )

  return {
    auditLog: auditLogRef.current,
    applyPatchCall,
    applyReviewedOperation,
    beginAgentTurn,
    endAgentTurn,
    parseUnifiedPatch,
    rollbackOperation,
    runToolCall,
  }
}
