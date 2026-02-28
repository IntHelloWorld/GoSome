import { expressify } from '@overleaf/promise-utils'
import { Summary } from '../../models/Summary.mjs'

/**
 * Get all summaries for a document
 */
async function getSummaries(req, res) {
  const { projectId, docId } = req.params

  try {
    const summaries = await Summary.find({
      project_id: projectId,
      doc_id: docId
    }).exec()

    res.json({ summaries })
  } catch (error) {
    res.status(500).json({
      message: 'Error fetching summaries',
      error: error.message
    })
  }
}

/**
 * Update or create a summary for a paragraph
 */
async function updateSummary(req, res) {
  const { projectId, docId, paragraphId } = req.params
  const { content } = req.body

  try {
    const summary = await Summary.findOneAndUpdate(
      {
        project_id: projectId,
        doc_id: docId,
        paragraph_id: paragraphId
      },
      {
        project_id: projectId,
        doc_id: docId,
        paragraph_id: paragraphId,
        content
      },
      {
        upsert: true,
        new: true
      }
    ).exec()

    res.json({ summary })
  } catch (error) {
    res.status(500).json({
      message: 'Error updating summary',
      error: error.message
    })
  }
}

/**
 * Delete a summary for a paragraph
 */
async function deleteSummary(req, res) {
  const { projectId, docId, paragraphId } = req.params

  try {
    await Summary.deleteOne({
      project_id: projectId,
      doc_id: docId,
      paragraph_id: paragraphId
    }).exec()

    res.json({ message: 'Summary deleted successfully' })
  } catch (error) {
    res.status(500).json({
      message: 'Error deleting summary',
      error: error.message
    })
  }
}

const SchemaPanelController = {
  getSummaries: expressify(getSummaries),
  updateSummary: expressify(updateSummary),
  deleteSummary: expressify(deleteSummary)
}

export default SchemaPanelController
