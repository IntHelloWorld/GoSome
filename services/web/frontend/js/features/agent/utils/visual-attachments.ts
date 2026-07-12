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
  if (RASTER_MIME_BY_EXTENSION.has(extension) || extension === 'svg') {
    return 'image' as const
  }
  if (extension === 'pdf') {
    return 'pdf' as const
  }
  return null
}

function getAgentVisualAttachmentMimeType(name: string) {
  const extension = getExtension(name)
  if (extension === 'pdf') {
    return 'application/pdf'
  }
  if (extension === 'svg') {
    return 'image/svg+xml'
  }
  return RASTER_MIME_BY_EXTENSION.get(extension) ?? null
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

function normalizeRequestedVisualPath(path: string) {
  const parts: string[] = []
  for (const part of path.replace(/\\/g, '/').split('/')) {
    if (!part || part === '.') {
      continue
    }
    if (part === '..') {
      parts.pop()
      continue
    }
    parts.push(part)
  }
  return parts.join('/')
}

function stripSupportedVisualExtension(path: string) {
  const extension = getExtension(path)
  if (
    RASTER_MIME_BY_EXTENSION.has(extension) ||
    extension === 'svg' ||
    extension === 'pdf'
  ) {
    return path.slice(0, -(extension.length + 1))
  }
  return path
}

function matchesRequestedVisualPath(filePath: string, requestedPath: string) {
  return (
    filePath === requestedPath ||
    stripSupportedVisualExtension(filePath) === requestedPath
  )
}

export function resolveAgentProjectVisualAttachments(
  rootFolder: Folder,
  paths: string[]
): AgentAttachableProjectFile[] {
  const files = collectAgentAttachableProjectFiles(rootFolder)

  return paths.map(rawPath => {
    const requestedPath = normalizeRequestedVisualPath(rawPath)
    if (!requestedPath) {
      throw new Error(`Invalid project image path: ${rawPath}`)
    }

    const exactMatches = files.filter(file =>
      matchesRequestedVisualPath(file.path, requestedPath)
    )
    const matches =
      exactMatches.length > 0
        ? exactMatches
        : files.filter(file => {
            const suffix = `/${requestedPath}`
            return (
              file.path.endsWith(suffix) ||
              stripSupportedVisualExtension(file.path).endsWith(suffix)
            )
          })

    if (matches.length === 0) {
      throw new Error(`Project image file not found: ${rawPath}`)
    }
    if (matches.length > 1) {
      throw new Error(
        `Project image path is ambiguous: ${rawPath}. Matches: ${matches
          .map(file => file.path)
          .join(', ')}`
      )
    }
    return matches[0]
  })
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

async function waitForVisualTask<T>(
  promise: Promise<T>,
  signal?: AbortSignal,
  cancel?: () => void
) {
  throwIfAborted(signal)
  if (!signal) {
    return await promise
  }

  let handleAbort: (() => void) | undefined
  const aborted = new Promise<never>((_resolve, reject) => {
    handleAbort = () => {
      reject(
        new DOMException('Agent visual attachment cancelled.', 'AbortError')
      )
      cancel?.()
    }
    signal.addEventListener('abort', handleAbort, { once: true })
  })

  try {
    return await Promise.race([promise, aborted])
  } finally {
    signal.removeEventListener('abort', handleAbort!)
  }
}

async function rasterAttachmentToDataUrl(
  projectId: string,
  attachment: AgentVisualAttachment,
  signal?: AbortSignal
) {
  const blob = await fetchProjectBlob(projectId, attachment.hash, signal)
  if (attachment.mimeType === 'image/svg+xml') {
    const blobUrl = URL.createObjectURL(blob)
    try {
      const image = new Image()
      const loaded = new Promise<void>((resolve, reject) => {
        image.onload = () => resolve()
        image.onerror = () =>
          reject(new Error(`Failed to decode SVG image: ${attachment.path}`))
      })
      image.src = blobUrl
      await waitForVisualTask(loaded, signal, () => {
        image.src = ''
      })

      if (!image.naturalWidth || !image.naturalHeight) {
        throw new Error(`SVG image has no renderable size: ${attachment.path}`)
      }
      const maxDimension = 2048
      const scale = Math.min(
        1,
        maxDimension / Math.max(image.naturalWidth, image.naturalHeight)
      )
      const canvas = document.createElement('canvas')
      canvas.width = Math.ceil(image.naturalWidth * scale)
      canvas.height = Math.ceil(image.naturalHeight * scale)
      canvas
        .getContext('2d')!
        .drawImage(image, 0, 0, canvas.width, canvas.height)
      const dataUrl = canvas.toDataURL('image/png')
      assertDataUrlSize(dataUrl, attachment.path)
      return dataUrl
    } finally {
      URL.revokeObjectURL(blobUrl)
    }
  }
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
  const loadingTask = loadPdfDocumentFromUrl(pdfUrl)
  const pdf = await waitForVisualTask(loadingTask.promise, options.signal, () => {
    void loadingTask.destroy()
  })
  try {
    const page = await waitForVisualTask(pdf.getPage(1), options.signal)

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

    const renderTask = page.render({
      canvasContext: canvas.getContext('2d')!,
      viewport,
    })
    await waitForVisualTask(renderTask.promise, options.signal, () => {
      renderTask.cancel()
    })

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
