import { deleteJSON, getJSON, putJSON } from '@/infrastructure/fetch-json'
import getMeta from '@/utils/meta'
import { readStoredAiConfig } from '@/features/schema-panel/hooks/use-ai-config'
import type {
  ComposerSummaryDto,
  ComposerSummarySyncStatus,
} from '../types/composer-summary'
import type { ComposerHistoryOrigin } from '../types/history-origin'

interface SummaryUpsertBody {
  summary: string
  sectionTitle?: string
  sectionLevel?: number
  language: string
  from: number
  to: number
  syncStatus?: ComposerSummarySyncStatus
  origin?: ComposerHistoryOrigin
}

interface SummaryStreamParams {
  projectId: string
  docId: string
  paragraphId: string
  paragraphText: string
  language: string
  sectionTitle?: string
  signal: AbortSignal
  onChunk: (chunk: string) => void
}

interface DocumentStreamParams {
  projectId: string
  docId: string
  paragraphId: string
  summary: string
  sectionTitle?: string
  signal: AbortSignal
  onChunk: (chunk: string) => void
}

interface StoredAiConfig {
  model: string | null
  baseUrl: string | null
  apiKey: string
}

async function withRetry<T>(
  fn: () => Promise<T>,
  maxRetries = 3,
  initialDelay = 1000
): Promise<T> {
  let lastError: Error

  for (let i = 0; i < maxRetries; i++) {
    try {
      return await fn()
    } catch (error) {
      lastError = error as Error
      if (i < maxRetries - 1) {
        const delay = initialDelay * Math.pow(2, i)
        console.error(
          `Request failed, retrying in ${delay}ms... (attempt ${i + 1}/${maxRetries})`,
          error
        )
        await new Promise(resolve => setTimeout(resolve, delay))
      }
    }
  }

  throw lastError!
}

function getStoredAiConfig(): StoredAiConfig | undefined {
  const { model, baseUrl, apiKey } = readStoredAiConfig()

  if (!apiKey) {
    return undefined
  }

  return { model, baseUrl, apiKey }
}

async function streamTextResponse(
  response: Response,
  onChunk: (chunk: string) => void
) {
  if (!response.ok) {
    throw new Error(`HTTP error! status: ${response.status}`)
  }

  if (!response.body) {
    throw new Error('ReadableStream not supported')
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder('utf-8')

  while (true) {
    const { value, done } = await reader.read()
    if (done) {
      break
    }

    const chunk = decoder.decode(value, { stream: true })
    if (chunk) {
      onChunk(chunk)
    }
  }

  decoder.decode()
}

export async function fetchSummaries(
  projectId: string,
  docId: string,
  signal?: AbortSignal
): Promise<ComposerSummaryDto[]> {
  const response = await withRetry(() =>
    getJSON<{ summaries: ComposerSummaryDto[] }>(
      `/project/${projectId}/docs/${docId}/summaries`,
      { signal }
    )
  )

  return response.summaries
}

export async function saveSummary(
  projectId: string,
  docId: string,
  paragraphId: string,
  body: SummaryUpsertBody
): Promise<ComposerSummaryDto> {
  const response = await withRetry(() =>
    putJSON<{ summary: ComposerSummaryDto }>(
      `/project/${projectId}/docs/${docId}/summaries/${paragraphId}`,
      { body }
    )
  )

  return response.summary
}

export async function removeSummary(
  projectId: string,
  docId: string,
  paragraphId: string,
  options: { origin?: ComposerHistoryOrigin } = {}
) {
  await withRetry(() =>
    deleteJSON(`/project/${projectId}/docs/${docId}/summaries/${paragraphId}`, {
      body: {
        ...(options.origin ? { origin: options.origin } : {}),
      },
    })
  )
}

export async function saveSummarySyncStatus(
  projectId: string,
  docId: string,
  paragraphId: string,
  syncStatus: Exclude<ComposerSummarySyncStatus, 'empty'>,
  options: { origin?: ComposerHistoryOrigin } = {}
) {
  await withRetry(() =>
    putJSON(`/project/${projectId}/docs/${docId}/summaries/${paragraphId}/sync-status`, {
      body: {
        syncStatus,
        ...(options.origin ? { origin: options.origin } : {}),
      }
    })
  )
}

export async function generateSummaryStream({
  projectId,
  docId,
  paragraphId,
  paragraphText,
  language,
  sectionTitle,
  signal,
  onChunk,
}: SummaryStreamParams) {
  const response = await fetch(
    `/project/${projectId}/docs/${docId}/summaries/${paragraphId}/generate-stream`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Csrf-Token': getMeta('ol-csrfToken') || '',
        Accept: 'text/plain',
      },
      body: JSON.stringify({
        paragraphText,
        language,
        sectionTitle,
        aiConfig: getStoredAiConfig(),
      }),
      signal,
    }
  )

  await streamTextResponse(response, onChunk)
}

export async function generateDocumentStream({
  projectId,
  docId,
  paragraphId,
  summary,
  sectionTitle,
  signal,
  onChunk,
}: DocumentStreamParams) {
  let fullContent = ''

  const response = await fetch(
    `/project/${projectId}/docs/${docId}/summaries/${paragraphId}/generate-doc-stream`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Csrf-Token': getMeta('ol-csrfToken') || '',
        Accept: 'text/plain',
      },
      body: JSON.stringify({
        summary,
        sectionTitle,
        aiConfig: getStoredAiConfig(),
      }),
      signal,
    }
  )

  await streamTextResponse(response, chunk => {
    fullContent += chunk
    onChunk(chunk)
  })

  return fullContent
}
