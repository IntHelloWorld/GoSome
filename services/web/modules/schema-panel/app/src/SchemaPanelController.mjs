import { expressify } from '@overleaf/promise-utils'
import SchemaSummaryHandler from '../../../../app/src/Features/SchemaPanel/SchemaSummaryHandler.mjs'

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
    const { docId, paragraphId } = req.params
    const { summary, sectionTitle, sectionLevel, language, from, to } = req.body
    
    const result = await SchemaSummaryHandler.promises.upsertSummary(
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

export default {
  getSummaries: expressify(getSummaries),
  updateSummary: expressify(updateSummary),
  deleteSummary: expressify(deleteSummary),
}
