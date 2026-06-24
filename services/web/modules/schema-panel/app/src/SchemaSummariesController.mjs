import { Readable } from 'stream'
import { expressify } from '@overleaf/promise-utils'
import SchemaSummaryHandler from '../../../../app/src/Features/SchemaPanel/SchemaSummaryHandler.mjs'
import AiSummaryService from '../../../../app/src/Features/SchemaPanel/AiSummaryService.mjs'
import SessionManager from '../../../../app/src/Features/Authentication/SessionManager.mjs'

async function getSummaries(req, res, next) {
  try {
    const { doc_id } = req.params
    const { project_id } = req.params
    const summaries = await SchemaSummaryHandler.promises.getSummariesForDoc(
      project_id,
      doc_id
    )
    res.json({ summaries })
  } catch (error) {
    next(error)
  }
}

async function getProjectSummaries(req, res, next) {
  try {
    const { project_id } = req.params
    const summaries = await SchemaSummaryHandler.promises.getSummariesForProject(project_id)
    res.json({ summaries })
  } catch (error) {
    next(error)
  }
}

async function updateSummary(req, res, next) {
  try {
    const { project_id, doc_id, paragraph_id } = req.params
    const userId = SessionManager.getLoggedInUserId(req.session)
    const {
      summary,
      sectionTitle,
      sectionLevel,
      language,
      from,
      to,
      isVirtual,
      insertAfter,
      insertPosition,
      position,
      anchorParagraphId,
      syncStatus,
      origin,
    } = req.body

    console.log('[SchemaSummariesController] updateSummary:', {
      project_id,
      doc_id,
      paragraph_id,
      summaryLength: summary?.length,
      from,
      to,
      isVirtual,
    })

    const data = {
      summary: summary || '',
      sectionTitle,
      sectionLevel,
      language: language || 'en',
      from: from || 0,
      to: to || 0,
      status: 'completed',
      syncStatus: syncStatus || (summary ? 'summary_unsynced' : 'empty'),
      userId,
    }
    if (isVirtual !== undefined) data.isVirtual = isVirtual
    if (insertAfter !== undefined) data.insertAfter = insertAfter
    if (insertPosition !== undefined) data.insertPosition = insertPosition
    if (position !== undefined) data.position = position
    if (anchorParagraphId !== undefined) data.anchorParagraphId = anchorParagraphId
    if (origin !== undefined) data.origin = origin

    const result = await SchemaSummaryHandler.promises.upsertSummary(
      project_id,
      doc_id,
      paragraph_id,
      data
    )

    console.log('[SchemaSummariesController] updateSummary result:', {
      id: result._id,
      status: result.status,
      syncStatus: result.syncStatus,
    })

    res.json({ summary: result })
  } catch (error) {
    console.error('[SchemaSummariesController] updateSummary error:', error)
    next(error)
  }
}

async function deleteSummary(req, res, next) {
  try {
    const { project_id, doc_id, paragraph_id } = req.params
    const userId = SessionManager.getLoggedInUserId(req.session)
    const { origin } = req.body || {}
    await SchemaSummaryHandler.promises.deleteSummary(
      project_id,
      doc_id,
      paragraph_id,
      { userId, origin }
    )
    console.log('[SchemaSummariesController] deleteSummary success:', { project_id, doc_id, paragraph_id })
    res.json({ success: true })
  } catch (error) {
    console.error('[SchemaSummariesController] deleteSummary error:', error)
    next(error)
  }
}

async function deleteProjectSummaries(req, res, next) {
  try {
    const { project_id } = req.params
    const userId = SessionManager.getLoggedInUserId(req.session)
    const result =
      await SchemaSummaryHandler.promises.deleteAllSummariesForProject(
        project_id,
        { userId }
      )
    res.json({ success: true, deletedCount: result.deletedCount })
  } catch (error) {
    next(error)
  }
}

async function generateSummaryStream(req, res, next) {
  const abortController = new AbortController()
  req.on('close', () => abortController.abort())

  try {
    const { project_id, doc_id, paragraph_id } = req.params
    const { paragraphText, sectionTitle, language, aiConfig } = req.body
    const userId = SessionManager.getLoggedInUserId(req.session)

    const result = await AiSummaryService.generateSummaryStream(
      paragraphText,
      sectionTitle,
      language || 'en',
      { abortSignal: abortController.signal, aiConfig }
    )

    const response = result.toTextStreamResponse()
    res.setHeader('Content-Type', 'text/plain; charset=utf-8')
    res.setHeader('Transfer-Encoding', 'chunked')

    const nodeReadable = Readable.fromWeb(response.body)
    nodeReadable.pipe(res)

    const generatedSummary = await result.text

    await SchemaSummaryHandler.promises.upsertSummary(
      project_id,
      doc_id,
      paragraph_id,
      {
        summary: generatedSummary,
        sectionTitle,
        language: language || 'en',
        from: 0,
        to: 0,
        status: 'completed',
        syncStatus: 'synced',
        userId,
      }
    )
  } catch (error) {
    if (error.name === 'AbortError') {
      return
    }
    if (!res.headersSent) {
      next(error)
    }
  }
}

async function generateDocumentStream(req, res, next) {
  const abortController = new AbortController()
  req.on('close', () => abortController.abort())

  try {
    const { summary, sectionTitle, aiConfig } = req.body

    const result = await AiSummaryService.generateDocumentStream(
      summary,
      sectionTitle,
      { abortSignal: abortController.signal, aiConfig }
    )

    const response = result.toTextStreamResponse()
    res.setHeader('Content-Type', 'text/plain; charset=utf-8')
    res.setHeader('Transfer-Encoding', 'chunked')

    const nodeReadable = Readable.fromWeb(response.body)
    nodeReadable.pipe(res)

    await result.text
  } catch (error) {
    if (error.name === 'AbortError') {
      return
    }
    if (!res.headersSent) {
      next(error)
    }
  }
}

async function updateSyncStatus(req, res, next) {
  try {
    const { project_id, doc_id, paragraph_id } = req.params
    const userId = SessionManager.getLoggedInUserId(req.session)
    const { syncStatus, origin } = req.body

    const allowedValues = ['synced', 'summary_unsynced', 'text_unsynced']
    if (!allowedValues.includes(syncStatus)) {
      return res.status(400).json({ error: 'Invalid syncStatus value' })
    }

    const result = await SchemaSummaryHandler.promises.updateSyncStatus(
      project_id,
      doc_id,
      paragraph_id,
      syncStatus,
      { userId, origin }
    )

    if (!result) {
      return res.status(404).json({ error: 'Summary not found' })
    }

    res.json({ summary: result })
  } catch (error) {
    next(error)
  }
}

export default {
  getSummaries: expressify(getSummaries),
  getProjectSummaries: expressify(getProjectSummaries),
  updateSummary: expressify(updateSummary),
  updateSyncStatus: expressify(updateSyncStatus),
  deleteSummary: expressify(deleteSummary),
  deleteProjectSummaries: expressify(deleteProjectSummaries),
  generateSummaryStream,
  generateDocumentStream,
}
