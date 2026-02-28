import logger from '@overleaf/logger'

import SchemaPanelController from './SchemaPanelController.mjs'
import AuthorizationMiddleware from '../../../../app/src/Features/Authorization/AuthorizationMiddleware.mjs'

export default {
  apply(webRouter) {
    logger.debug({}, 'Init schema-panel router')

    // Get all summaries for a document
    webRouter.get(
      '/project/:projectId/docs/:docId/summaries',
      AuthorizationMiddleware.ensureUserCanReadProject,
      SchemaPanelController.getSummaries
    )

    // Update a summary for a paragraph
    webRouter.put(
      '/project/:projectId/docs/:docId/summaries/:paragraphId',
      AuthorizationMiddleware.ensureUserCanWriteProjectContent,
      SchemaPanelController.updateSummary
    )

    // Delete a summary for a paragraph
    webRouter.delete(
      '/project/:projectId/docs/:docId/summaries/:paragraphId',
      AuthorizationMiddleware.ensureUserCanWriteProjectContent,
      SchemaPanelController.deleteSummary
    )

    // Generate summary for a paragraph
    webRouter.post(
      '/project/:projectId/docs/:docId/summaries/:paragraphId/generate',
      AuthorizationMiddleware.ensureUserCanWriteProjectContent,
      SchemaPanelController.generateSummary
    )

    // Generate document from summary
    webRouter.post(
      '/project/:projectId/docs/:docId/summaries/:paragraphId/generate-doc',
      AuthorizationMiddleware.ensureUserCanWriteProjectContent,
      SchemaPanelController.generateDocument
    )
  },
}
