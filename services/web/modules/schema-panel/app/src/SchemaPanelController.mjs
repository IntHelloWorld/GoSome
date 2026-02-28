import { expressify } from '@overleaf/promise-utils'
import SchemaSummaryHandler from '../../../../app/src/Features/SchemaPanel/SchemaSummaryHandler.mjs'
import AiSummaryService from '../../../../app/src/AiSummaryService.mjs'

async function getSummaries(req, res, next) {
  try {
    const { docId } = req.params
    const summaries = await SchemaSummaryHandler.promises.getSummariesForDoc(docId)
    res.json({ summaries })
  } catch (error) {
    next(error)
  }
}

async function updateSummary(req, res, next) {
  try {
    const { projectId, docId, paragraphId } = req.params
    const { summary, sectionTitle, sectionLevel, language, from, to } = req.body
    
    const result = await SchemaSummaryHandler.promises.upsertSummary(
      projectId,
      docId,
      paragraphId,
      {
        summary: summary || '',
        sectionTitle,
        sectionLevel,
        language: language || 'en',
        from: from || 0,
        to: to || 0,
        status: 'completed',
      }
    )
    
    res.json({ summary: result })
  } catch (error) {
    next(error)
  }
}

async function deleteSummary(req, res, next) {
  try {
    const { docId, paragraphId } = req.params
    await SchemaSummaryHandler.promises.deleteSummary(docId, paragraphId)
    res.json({ success: true })
  } catch (error) {
    next(error)
  }
}

async function generateSummary(req, res, next) {
  try {
    const { projectId, docId, paragraphId } = req.params
    const { paragraphText, sectionTitle, language } = req.body

    const generatedSummary = await AiSummaryService.generateSummary(
      paragraphText,
      sectionTitle,
      language || 'en'
    )

    const result = await SchemaSummaryHandler.promises.upsertSummary(
      projectId,
      docId,
      paragraphId,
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

async function generateDocument(req, res, next) {
  try {
    const { paragraphId } = req.params
    const { summary, sectionTitle } = req.body

    const generatedContent = await AiSummaryService.generateDocument(
      summary,
      sectionTitle
    )

    res.json({ documentContent: generatedContent })
  } catch (error) {
    next(error)
  }
}

export default {
  getSummaries: expressify(getSummaries),
  updateSummary: expressify(updateSummary),
  deleteSummary: expressify(deleteSummary),
  generateSummary: expressify(generateSummary),
  generateDocument: expressify(generateDocument),
}
