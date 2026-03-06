import logger from '@overleaf/logger'

import SchemaPanelController from './SchemaPanelController.mjs'
import AuthorizationMiddleware from '../../../../app/src/Features/Authorization/AuthorizationMiddleware.mjs'

export default {
  apply(webRouter) {
    logger.debug({}, 'Init schema-panel router')

    // Get all summaries for a document
    webRouter.get(
      '/project/:project_id/docs/:doc_id/summaries',
      AuthorizationMiddleware.ensureUserCanReadProject,
      SchemaPanelController.getSummaries
    )

    // Update a summary for a paragraph
    webRouter.put(
      '/project/:project_id/docs/:doc_id/summaries/:paragraph_id',
      AuthorizationMiddleware.ensureUserCanWriteProjectContent,
      SchemaPanelController.updateSummary
    )

    // Delete a summary for a paragraph
    webRouter.delete(
      '/project/:project_id/docs/:doc_id/summaries/:paragraph_id',
      AuthorizationMiddleware.ensureUserCanWriteProjectContent,
      SchemaPanelController.deleteSummary
    )

    // Generate summary for a paragraph
    webRouter.post(
      '/project/:project_id/docs/:doc_id/summaries/:paragraph_id/generate',
      AuthorizationMiddleware.ensureUserCanWriteProjectContent,
      SchemaPanelController.generateSummary
    )

    // Generate document from summary
    webRouter.post(
      '/project/:project_id/docs/:doc_id/summaries/:paragraph_id/generate-doc',
      AuthorizationMiddleware.ensureUserCanWriteProjectContent,
      SchemaPanelController.generateDocument
    )

    // Generate summary stream for a paragraph
    webRouter.post(
      '/project/:project_id/docs/:doc_id/summaries/:paragraph_id/generate-stream',
      AuthorizationMiddleware.ensureUserCanWriteProjectContent,
      SchemaPanelController.generateSummaryStream
    )

    // Generate document stream from summary
    webRouter.post(
      '/project/:project_id/docs/:doc_id/summaries/:paragraph_id/generate-doc-stream',
      AuthorizationMiddleware.ensureUserCanWriteProjectContent,
      SchemaPanelController.generateDocumentStream
    )
  },
}
