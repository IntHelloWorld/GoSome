import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import MaterialIcon from '@/shared/components/material-icon'
import { useProjectContext } from '@/shared/context/project-context'
import type { AgentVisualAttachment } from '../types/agent'
import { renderProjectPdfFirstPageDataUrl } from '../utils/visual-attachments'
import { useTranslation } from 'react-i18next'

const PREVIEW_SCALE_STEP = 0.25
const PREVIEW_SCALE_MIN = 0.5
const PREVIEW_SCALE_MAX = 3

function getAttachmentBlobUrl(
  projectId: string,
  attachment: AgentVisualAttachment
) {
  return `/project/${projectId}/blob/${attachment.hash}`
}

function AgentAttachmentThumbnail({
  attachment,
}: {
  attachment: AgentVisualAttachment
}) {
  const { projectId } = useProjectContext()
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState('')
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (attachment.kind !== 'pdf') {
      return
    }

    let cancelled = false
    setPdfPreviewUrl('')
    setFailed(false)

    renderProjectPdfFirstPageDataUrl(projectId, attachment.hash)
      .then(dataUrl => {
        if (!cancelled) {
          setPdfPreviewUrl(dataUrl)
        }
      })
      .catch(() => {
        if (!cancelled) {
          setFailed(true)
        }
      })

    return () => {
      cancelled = true
    }
  }, [attachment.hash, attachment.kind, projectId])

  if (failed) {
    return (
      <span className="agent-attachment-preview__fallback">
        <MaterialIcon type="image_not_supported" />
      </span>
    )
  }

  if (attachment.kind === 'pdf') {
    if (!pdfPreviewUrl) {
      return (
        <span className="agent-attachment-preview__fallback">
          <MaterialIcon type="picture_as_pdf" />
        </span>
      )
    }

    return (
      <img
        className="agent-attachment-preview__image"
        src={pdfPreviewUrl}
        alt=""
      />
    )
  }

  return (
    <img
      className="agent-attachment-preview__image"
      src={getAttachmentBlobUrl(projectId, attachment)}
      alt=""
      onError={() => setFailed(true)}
    />
  )
}

export function AgentAttachmentPreview({
  attachments,
  onRemove,
  onOpenPreview,
}: {
  attachments: AgentVisualAttachment[]
  onRemove?: (attachmentId: string) => void
  onOpenPreview?: (attachment: AgentVisualAttachment) => void
}) {
  const { t } = useTranslation()

  if (attachments.length === 0) {
    return null
  }

  return (
    <div className="agent-attachment-preview-list">
      {attachments.map(attachment => (
        <div className="agent-attachment-preview" key={attachment.id}>
          {onOpenPreview ? (
            <button
              type="button"
              className="agent-attachment-preview__trigger"
              aria-label={t('agent_preview_attachment', {
                name: attachment.name,
              })}
              onClick={() => onOpenPreview(attachment)}
            >
              <AgentAttachmentThumbnail attachment={attachment} />
            </button>
          ) : (
            <AgentAttachmentThumbnail attachment={attachment} />
          )}
          {onRemove && (
            <button
              type="button"
              className="agent-attachment-preview__remove"
              aria-label={t('agent_remove_attachment', {
                name: attachment.name,
              })}
              onClick={() => onRemove(attachment.id)}
            >
              <MaterialIcon type="close" />
            </button>
          )}
        </div>
      ))}
    </div>
  )
}

export function AgentAttachmentPreviewDialog({
  attachment,
  onClose,
}: {
  attachment: AgentVisualAttachment
  onClose: () => void
}) {
  const { t } = useTranslation()
  const { projectId } = useProjectContext()
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState('')
  const [failed, setFailed] = useState(false)
  const [scale, setScale] = useState(1)

  useEffect(() => {
    setScale(1)
  }, [attachment.id])

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  useEffect(() => {
    if (attachment.kind !== 'pdf') {
      setPdfPreviewUrl('')
      setFailed(false)
      return
    }

    let cancelled = false
    setPdfPreviewUrl('')
    setFailed(false)

    renderProjectPdfFirstPageDataUrl(projectId, attachment.hash)
      .then(dataUrl => {
        if (!cancelled) {
          setPdfPreviewUrl(dataUrl)
        }
      })
      .catch(() => {
        if (!cancelled) {
          setFailed(true)
        }
      })

    return () => {
      cancelled = true
    }
  }, [attachment.hash, attachment.kind, projectId])

  const previewUrl =
    attachment.kind === 'pdf'
      ? pdfPreviewUrl
      : getAttachmentBlobUrl(projectId, attachment)
  const scalePercent = Math.round(scale * 100)
  const canZoomOut = scale > PREVIEW_SCALE_MIN
  const canZoomIn = scale < PREVIEW_SCALE_MAX

  const zoomOut = () => {
    setScale(current =>
      Math.max(PREVIEW_SCALE_MIN, current - PREVIEW_SCALE_STEP)
    )
  }

  const zoomIn = () => {
    setScale(current =>
      Math.min(PREVIEW_SCALE_MAX, current + PREVIEW_SCALE_STEP)
    )
  }

  return createPortal(
    <div className="agent-attachment-preview-dialog" role="dialog" aria-modal>
      <div
        className="agent-attachment-preview-dialog__toolbar"
        aria-label={t('agent_preview_controls')}
      >
        <button
          type="button"
          className="agent-attachment-preview-dialog__control"
          aria-label={t('agent_zoom_out')}
          disabled={!canZoomOut}
          onClick={zoomOut}
        >
          <MaterialIcon type="remove" />
        </button>
        <span className="agent-attachment-preview-dialog__scale">
          {scalePercent}%
        </span>
        <button
          type="button"
          className="agent-attachment-preview-dialog__control"
          aria-label={t('agent_zoom_in')}
          disabled={!canZoomIn}
          onClick={zoomIn}
        >
          <MaterialIcon type="add" />
        </button>
        <button
          type="button"
          className="agent-attachment-preview-dialog__control"
          aria-label={t('agent_reset_zoom')}
          disabled={scale === 1}
          onClick={() => setScale(1)}
        >
          <MaterialIcon type="center_focus_strong" />
        </button>
      </div>
      <button
        type="button"
        className="agent-attachment-preview-dialog__close"
        aria-label={t('agent_close_preview')}
        onClick={onClose}
      >
        <MaterialIcon type="close" />
      </button>
      <div className="agent-attachment-preview-dialog__stage">
        {previewUrl && !failed ? (
          <div
            className="agent-attachment-preview-dialog__canvas"
            style={{
              width: `${scale * 100}%`,
              maxWidth: `${1280 * scale}px`,
            }}
          >
            <img
              className="agent-attachment-preview-dialog__image"
              src={previewUrl}
              alt={attachment.name}
              onError={() => setFailed(true)}
            />
          </div>
        ) : (
          <div className="agent-attachment-preview-dialog__fallback">
            <MaterialIcon
              type={attachment.kind === 'pdf' ? 'picture_as_pdf' : 'image'}
            />
          </div>
        )}
      </div>
    </div>,
    document.body
  )
}
