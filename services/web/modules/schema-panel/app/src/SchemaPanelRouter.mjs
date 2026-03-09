import logger from '@overleaf/logger'

import SchemaPanelController from './SchemaPanelController.mjs'
import AuthorizationMiddleware from '../../../../app/src/Features/Authorization/AuthorizationMiddleware.mjs'

export default {
  apply(webRouter) {
    logger.debug({}, 'Init schema-panel router')

    // Get document structures for a project (sections + compilation order)
    webRouter.get(
      '/project/:project_id/doc-structures',
      AuthorizationMiddleware.ensureUserCanReadProject,
      SchemaPanelController.getDocStructures
    )

    // Get all summaries for a project (overview)
    webRouter.get(
      '/project/:project_id/summaries',
      AuthorizationMiddleware.ensureUserCanReadProject,
      SchemaPanelController.getProjectSummaries
    )

    // Delete all summaries for a project
    webRouter.delete(
      '/project/:project_id/summaries',
      AuthorizationMiddleware.ensureUserCanWriteProjectContent,
      SchemaPanelController.deleteProjectSummaries
    )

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

    // Update sync status override for a paragraph
    webRouter.put(
      '/project/:project_id/docs/:doc_id/summaries/:paragraph_id/sync-status',
      AuthorizationMiddleware.ensureUserCanWriteProjectContent,
      SchemaPanelController.updateSyncStatusOverride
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
