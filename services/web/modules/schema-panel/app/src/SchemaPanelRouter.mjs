import logger from '@overleaf/logger'

import SchemaSummariesController from './SchemaSummariesController.mjs'
import ComposerController from './ComposerController.mjs'
import AgentController from './AgentController.mjs'
import AgentTurnController from '../../../../app/src/Features/Agent/AgentController.mjs'
import AuthorizationMiddleware from '../../../../app/src/Features/Authorization/AuthorizationMiddleware.mjs'

export default {
  apply(webRouter) {
    logger.debug({}, 'Init schema-panel router')

    // Get all summaries for a project (overview)
    webRouter.get(
      '/project/:project_id/summaries',
      AuthorizationMiddleware.ensureUserCanReadProject,
      SchemaSummariesController.getProjectSummaries
    )

    webRouter.post(
      '/project/:project_id/composer/init',
      AuthorizationMiddleware.ensureUserCanWriteProjectContent,
      ComposerController.initializeComposer
    )

    webRouter.post(
      '/project/:project_id/agent/operations/apply',
      AuthorizationMiddleware.ensureUserCanWriteProjectContent,
      AgentController.applyOperations
    )

    webRouter.post(
      '/project/:project_id/agent/session/open',
      AuthorizationMiddleware.ensureUserCanWriteProjectContent,
      AgentTurnController.openAgentSession
    )

    webRouter.post(
      '/project/:project_id/agent/session/heartbeat',
      AuthorizationMiddleware.ensureUserCanWriteProjectContent,
      AgentTurnController.heartbeatAgentSession
    )

    webRouter.post(
      '/project/:project_id/agent/session/close',
      AuthorizationMiddleware.ensureUserCanWriteProjectContent,
      AgentTurnController.closeAgentSession
    )

    webRouter.post(
      '/project/:project_id/agent/run-turn',
      AuthorizationMiddleware.ensureUserCanWriteProjectContent,
      AgentTurnController.runAgentTurn
    )

    webRouter.post(
      '/project/:project_id/agent/run-turn-stream',
      AuthorizationMiddleware.ensureUserCanWriteProjectContent,
      AgentTurnController.runAgentTurnStream
    )

    // Delete all summaries for a project
    webRouter.delete(
      '/project/:project_id/summaries',
      AuthorizationMiddleware.ensureUserCanWriteProjectContent,
      SchemaSummariesController.deleteProjectSummaries
    )

    // Get all summaries for a document
    webRouter.get(
      '/project/:project_id/docs/:doc_id/summaries',
      AuthorizationMiddleware.ensureUserCanReadProject,
      SchemaSummariesController.getSummaries
    )

    // Update a summary for a paragraph
    webRouter.put(
      '/project/:project_id/docs/:doc_id/summaries/:paragraph_id',
      AuthorizationMiddleware.ensureUserCanWriteProjectContent,
      SchemaSummariesController.updateSummary
    )

    // Delete a summary for a paragraph
    webRouter.delete(
      '/project/:project_id/docs/:doc_id/summaries/:paragraph_id',
      AuthorizationMiddleware.ensureUserCanWriteProjectContent,
      SchemaSummariesController.deleteSummary
    )

    // Update sync status for a paragraph
    webRouter.put(
      '/project/:project_id/docs/:doc_id/summaries/:paragraph_id/sync-status',
      AuthorizationMiddleware.ensureUserCanWriteProjectContent,
      SchemaSummariesController.updateSyncStatus
    )

    // Generate summary for a paragraph
    webRouter.post(
      '/project/:project_id/docs/:doc_id/summaries/:paragraph_id/generate',
      AuthorizationMiddleware.ensureUserCanWriteProjectContent,
      SchemaSummariesController.generateSummary
    )

    // Generate document from summary
    webRouter.post(
      '/project/:project_id/docs/:doc_id/summaries/:paragraph_id/generate-doc',
      AuthorizationMiddleware.ensureUserCanWriteProjectContent,
      SchemaSummariesController.generateDocument
    )

    // Generate summary stream for a paragraph
    webRouter.post(
      '/project/:project_id/docs/:doc_id/summaries/:paragraph_id/generate-stream',
      AuthorizationMiddleware.ensureUserCanWriteProjectContent,
      SchemaSummariesController.generateSummaryStream
    )

    // Generate document stream from summary
    webRouter.post(
      '/project/:project_id/docs/:doc_id/summaries/:paragraph_id/generate-doc-stream',
      AuthorizationMiddleware.ensureUserCanWriteProjectContent,
      SchemaSummariesController.generateDocumentStream
    )
  },
}
