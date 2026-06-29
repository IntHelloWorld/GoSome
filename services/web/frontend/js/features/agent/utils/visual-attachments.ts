import type { Folder } from '../../../../../types/folder'
import type {
  AgentMessageContentPart,
  AgentVisualAttachment,
} from '../types/agent'

export const MAX_AGENT_VISUAL_DATA_URL_LENGTH = 4 * 1024 * 1024
export const MAX_AGENT_VISUAL_ATTACHMENTS = 5

const RASTER_MIME_BY_EXTENSION = new Map<
  string,
  AgentVisualAttachment['mimeType']
>([
  ['png', 'image/png'],
  ['jpg', 'image/jpeg'],
  ['jpeg', 'image/jpeg'],
  ['webp', 'image/webp'],
])

export type AgentAttachableProjectFile = AgentVisualAttachment

export type AgentEncodedVisualAttachment = AgentVisualAttachment & {
  dataUrl: string
}

function getExtension(name: string) {
  return name.split('.').pop()?.toLowerCase() ?? ''
}

export function getAgentVisualAttachmentKind(name: string) {
  const extension = getExtension(name)
  if (RASTER_MIME_BY_EXTENSION.has(extension)) {
    return 'image' as const
  }
  if (extension === 'pdf') {
    return 'pdf' as const
  }
  return null
}

function getAgentVisualAttachmentMimeType(name: string) {
  const extension = getExtension(name)
  return extension === 'pdf'
    ? 'application/pdf'
    : (RASTER_MIME_BY_EXTENSION.get(extension) ?? null)
}

export function collectAgentAttachableProjectFiles(
  rootFolder: Folder
): AgentAttachableProjectFile[] {
  const files: AgentAttachableProjectFile[] = []

  const visit = (folder: Folder, pathPrefix: string[]) => {
    for (const file of folder.fileRefs) {
      const kind = getAgentVisualAttachmentKind(file.name)
      const mimeType = getAgentVisualAttachmentMimeType(file.name)
      const path = [...pathPrefix, file.name].join('/')
      if (kind && mimeType && path && file.hash) {
        files.push({
          id: file._id,
          path,
          name: file.name,
          hash: file.hash,
          kind,
          mimeType,
          ...(kind === 'pdf' ? { page: 1 } : {}),
        })
      }
    }

    for (const child of folder.folders) {
      visit(child, child.name ? [...pathPrefix, child.name] : pathPrefix)
    }
  }

  visit(rootFolder, [])
  return files.sort((left, right) => left.path.localeCompare(right.path))
}

function arrayBufferToBase64(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer)
  const chunkSize = 0x8000
  let binary = ''
  for (let index = 0; index < bytes.length; index += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize))
  }
  return window.btoa(binary)
}

async function fetchProjectBlob(
  projectId: string,
  hash: string,
  signal?: AbortSignal
) {
  const response = await fetch(`/project/${projectId}/blob/${hash}`, { signal })
  if (!response.ok) {
    throw new Error(`Failed to load visual attachment blob: ${response.status}`)
  }
  return await response.blob()
}

function assertDataUrlSize(dataUrl: string, path: string) {
  if (dataUrl.length > MAX_AGENT_VISUAL_DATA_URL_LENGTH) {
    throw new Error(
      `Visual attachment is too large for Agent vision input: ${path}`
    )
  }
}

function assertAttachmentCount(attachments: AgentVisualAttachment[]) {
  if (attachments.length > MAX_AGENT_VISUAL_ATTACHMENTS) {
    throw new Error(
      `Attach no more than ${MAX_AGENT_VISUAL_ATTACHMENTS} visual files.`
    )
  }
}

function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted) {
    throw new DOMException('Agent visual attachment cancelled.', 'AbortError')
  }
}

async function rasterAttachmentToDataUrl(
  projectId: string,
  attachment: AgentVisualAttachment,
  signal?: AbortSignal
) {
  const blob = await fetchProjectBlob(projectId, attachment.hash, signal)
  const dataUrl = `data:${attachment.mimeType};base64,${arrayBufferToBase64(
    await blob.arrayBuffer()
  )}`
  assertDataUrlSize(dataUrl, attachment.path)
  return dataUrl
}

export async function renderProjectPdfFirstPageDataUrl(
  projectId: string,
  hash: string,
  options: { signal?: AbortSignal; maxDimension?: number } = {}
) {
  const { loadPdfDocumentFromUrl } = await import(
    '@/features/pdf-preview/util/pdf-js'
  )
  const pdfUrl = `/project/${projectId}/blob/${hash}`
  const pdf = await loadPdfDocumentFromUrl(pdfUrl).promise
  try {
    throwIfAborted(options.signal)

    const page = await pdf.getPage(1)
    throwIfAborted(options.signal)

    const baseViewport = page.getViewport({ scale: 1 })
    const maxDimension = options.maxDimension ?? 1400
    const scale = Math.min(
      maxDimension / Math.max(baseViewport.width, baseViewport.height),
      2
    )
    const viewport = page.getViewport({ scale })
    const canvas = document.createElement('canvas')
    canvas.width = Math.ceil(viewport.width)
    canvas.height = Math.ceil(viewport.height)

    await page.render({
      canvasContext: canvas.getContext('2d')!,
      viewport,
    }).promise
    throwIfAborted(options.signal)

    const dataUrl = canvas.toDataURL('image/png')
    assertDataUrlSize(dataUrl, `blob:${hash}`)
    return dataUrl
  } finally {
    void pdf.destroy()
  }
}

async function pdfAttachmentToDataUrl(
  projectId: string,
  attachment: AgentVisualAttachment,
  signal?: AbortSignal
) {
  const dataUrl = await renderProjectPdfFirstPageDataUrl(projectId, attachment.hash, {
    signal,
  })
  assertDataUrlSize(dataUrl, attachment.path)
  return dataUrl
}

export async function encodeAgentVisualAttachments(
  projectId: string,
  attachments: AgentVisualAttachment[],
  signal?: AbortSignal
): Promise<AgentEncodedVisualAttachment[]> {
  assertAttachmentCount(attachments)
  return await Promise.all(
    attachments.map(async attachment => ({
      ...attachment,
      dataUrl:
        attachment.kind === 'pdf'
          ? await pdfAttachmentToDataUrl(projectId, attachment, signal)
          : await rasterAttachmentToDataUrl(projectId, attachment, signal),
    }))
  )
}

export function describeAgentAttachmentsForModel(
  attachments: AgentVisualAttachment[]
) {
  if (!attachments.length) {
    return ''
  }

  return [
    'Attached project visual files:',
    ...attachments.map(attachment => {
      const page = attachment.kind === 'pdf' ? ` page ${attachment.page ?? 1}` : ''
      return `- ${attachment.path} (${attachment.kind}${page})`
    }),
  ].join('\n')
}

export function buildAgentVisualMessageContent(
  text: string,
  attachments: AgentEncodedVisualAttachment[]
): AgentMessageContentPart[] {
  const summary = describeAgentAttachmentsForModel(attachments)
  const trimmed = text.trim()
  const textPart =
    trimmed && summary ? `${trimmed}\n\n${summary}` : trimmed || summary
  return [
    { type: 'input_text', text: textPart },
    ...attachments.map(attachment => ({
      type: 'input_image' as const,
      image_url: attachment.dataUrl,
      detail: 'high' as const,
    })),
  ]
}
