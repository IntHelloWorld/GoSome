import type { FindResult } from '@/features/file-tree/util/path'

export const FIGURE_PREVIEW_REQUEST_EVENT = 'schema-panel:figure-preview'

const FIGURE_PREVIEW_EXTENSIONS = [
  '.png',
  '.jpg',
  '.jpeg',
  '.pdf',
  '.svg',
  '.PNG',
  '.JPG',
  '.JPEG',
  '.PDF',
  '.SVG',
]

export interface FigurePreviewRequestDetail {
  path: string
}

export function getFigurePreviewPathCandidates(path: string) {
  if (/\.[^/]+$/.test(path)) {
    return [path]
  }

  return [
    path,
    ...FIGURE_PREVIEW_EXTENSIONS.map(extension => `${path}${extension}`),
  ]
}

export function requestFigurePreview(path: string) {
  window.dispatchEvent(
    new CustomEvent<FigurePreviewRequestDetail>(FIGURE_PREVIEW_REQUEST_EVENT, {
      detail: { path },
    })
  )
}

export function openFigurePreviewByPath(
  path: string,
  actions: {
    findEntityByPath: (path: string) => FindResult | null
    openFileWithId: (fileId: string) => void
    openRailTab: (tab: 'file-tree') => void
  }
) {
  for (const candidate of getFigurePreviewPathCandidates(path)) {
    const result = actions.findEntityByPath(candidate)
    if (result?.type === 'fileRef') {
      actions.openRailTab('file-tree')
      actions.openFileWithId(result.entity._id)
      return true
    }
  }

  return false
}
