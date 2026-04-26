import logger from '@overleaf/logger'

import ProjectSourceDocumentsController from './ProjectSourceDocumentsController.mjs'
import AuthorizationMiddleware from '../../../../app/src/Features/Authorization/AuthorizationMiddleware.mjs'

export default {
  apply(webRouter) {
    logger.debug({}, 'Init project-source-documents router')

    webRouter.get(
      '/project/:project_id/source-documents',
      AuthorizationMiddleware.ensureUserCanReadProject,
      ProjectSourceDocumentsController.getProjectSourceDocuments
    )

    webRouter.get(
      '/project/:project_id/source-documents/:doc_id',
      AuthorizationMiddleware.ensureUserCanReadProject,
      ProjectSourceDocumentsController.getProjectSourceDocument
    )

    webRouter.get(
      '/project/:project_id/doc-structures',
      AuthorizationMiddleware.ensureUserCanReadProject,
      ProjectSourceDocumentsController.getLegacyDocStructures
    )
  },
}
