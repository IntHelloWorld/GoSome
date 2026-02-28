import logger from '@overleaf/logger'

import SchemaPanelController from './SchemaPanelController.mjs'
import AuthorizationMiddleware from '../../../../app/src/Features/Authorization/AuthorizationMiddleware.mjs'

export default {
  apply(webRouter) {
    logger.debug({}, 'Init schema-panel router')

    webRouter.get(
      '/project/:projectId/docs/:docId/summaries',
      AuthorizationMiddleware.ensureProjectAccess,
      SchemaPanelController.getSummaries
    )

    webRouter.put(
      '/project/:projectId/docs/:docId/summaries/:paragraphId',
      AuthorizationMiddleware.ensureProjectAccess,
      SchemaPanelController.updateSummary
    )

    webRouter.delete(
      '/project/:projectId/docs/:docId/summaries/:paragraphId',
      AuthorizationMiddleware.ensureProjectAccess,
      SchemaPanelController.deleteSummary
    )
  }
}
