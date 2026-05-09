import { Readable } from 'stream'
import { expressify } from '@overleaf/promise-utils'
import SchemaSummaryHandler from '../../../../app/src/Features/SchemaPanel/SchemaSummaryHandler.mjs'
import AiSummaryService from '../../../../app/src/Features/SchemaPanel/AiSummaryService.mjs'

async function getSummaries(req, res, next) {
  try {
    const { doc_id } = req.params
    const summaries = await SchemaSummaryHandler.promises.getSummariesForDoc(doc_id)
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
    }
    if (isVirtual !== undefined) data.isVirtual = isVirtual
    if (insertAfter !== undefined) data.insertAfter = insertAfter
    if (insertPosition !== undefined) data.insertPosition = insertPosition
    if (position !== undefined) data.position = position
    if (anchorParagraphId !== undefined) data.anchorParagraphId = anchorParagraphId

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
    await SchemaSummaryHandler.promises.deleteSummary(doc_id, paragraph_id)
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
    const result = await SchemaSummaryHandler.promises.deleteAllSummariesForProject(project_id)
    res.json({ success: true, deletedCount: result.deletedCount })
  } catch (error) {
    next(error)
  }
}

async function generateSummary(req, res, next) {
  try {
    const { project_id, doc_id, paragraph_id } = req.params
    const { paragraphText, sectionTitle, language, aiConfig } = req.body

    const generatedSummary = await AiSummaryService.generateSummary(
      paragraphText,
      sectionTitle,
      language || 'en',
      aiConfig
    )

    const result = await SchemaSummaryHandler.promises.upsertSummary(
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
      }
    )

    res.json({ summary: result })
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

async function generateDocument(req, res, next) {
  try {
    const { paragraph_id } = req.params
    const { summary, sectionTitle, aiConfig } = req.body

    const generatedContent = await AiSummaryService.generateDocument(
      summary,
      sectionTitle,
      aiConfig
    )

    res.json({ documentContent: generatedContent })
  } catch (error) {
    next(error)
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
    const { doc_id, paragraph_id } = req.params
    const { syncStatus } = req.body

    const allowedValues = ['synced', 'summary_unsynced', 'text_unsynced']
    if (!allowedValues.includes(syncStatus)) {
      return res.status(400).json({ error: 'Invalid syncStatus value' })
    }

    const result = await SchemaSummaryHandler.promises.updateSyncStatus(
      doc_id,
      paragraph_id,
      syncStatus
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
  generateSummary: expressify(generateSummary),
  generateSummaryStream,
  generateDocument: expressify(generateDocument),
  generateDocumentStream,
}
