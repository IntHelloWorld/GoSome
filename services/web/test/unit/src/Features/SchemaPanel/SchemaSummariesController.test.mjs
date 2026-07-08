import { expect, vi } from 'vitest'
import sinon from 'sinon'
import mongodb from 'mongodb-legacy'

const { ObjectId } = mongodb

const MODULE_PATH = '../../../../../modules/schema-panel/app/src/SchemaSummariesController.mjs'

describe('SchemaSummariesController', function () {
  beforeEach(async function (ctx) {
    ctx.req = {
      params: {},
      body: {},
    }
    ctx.res = {
      json: sinon.stub(),
      status: sinon.stub().returnsThis(),
    }
    ctx.next = sinon.stub()

    ctx.mockSummary = {
      _id: new ObjectId(),
      docId: new ObjectId(),
      paragraphId: 'para-123',
      projectId: new ObjectId(),
      from: 0,
      to: 100,
      summary: 'Test summary',
      sectionTitle: 'Introduction',
      sectionLevel: 1,
      status: 'completed',
      language: 'en',
      syncStatus: 'synced',
      createdAt: new Date(),
      updatedAt: new Date(),
    }

    ctx.SchemaSummaryHandler = {
      promises: {
        getSummariesForDoc: sinon.stub(),
        getSummariesForProject: sinon.stub(),
        upsertSummary: sinon.stub(),
        deleteSummary: sinon.stub(),
        deleteAllSummariesForProject: sinon.stub(),
        updateSyncStatus: sinon.stub(),
      },
    }

    vi.doMock('../../../../app/src/Features/SchemaPanel/SchemaSummaryHandler.mjs', () => ({
      default: ctx.SchemaSummaryHandler,
    }))

    ctx.SchemaSummariesController = (await import(MODULE_PATH)).default
  })

  afterEach(function () {
    vi.resetModules()
  })

  describe('getSummaries', function () {
    beforeEach(function (ctx) {
      ctx.req.params = {
        doc_id: new ObjectId().toString(),
      }
    })

    it('should return summaries for a document', async function (ctx) {
      const summaries = [ctx.mockSummary]
      ctx.SchemaSummaryHandler.promises.getSummariesForDoc.resolves(summaries)

      await ctx.SchemaSummariesController.getSummaries(ctx.req, ctx.res, ctx.next)

      expect(ctx.SchemaSummaryHandler.promises.getSummariesForDoc).to.have.been.calledWith(
        ctx.req.params.doc_id
      )
      expect(ctx.res.json).to.have.been.calledWith({ summaries })
      expect(ctx.next).to.not.have.been.called
    })

    it('should return empty array when no summaries exist', async function (ctx) {
      ctx.SchemaSummaryHandler.promises.getSummariesForDoc.resolves([])

      await ctx.SchemaSummariesController.getSummaries(ctx.req, ctx.res, ctx.next)

      expect(ctx.res.json).to.have.been.calledWith({ summaries: [] })
    })

    it('should pass errors to next middleware', async function (ctx) {
      const error = new Error('Database error')
      ctx.SchemaSummaryHandler.promises.getSummariesForDoc.rejects(error)

      await ctx.SchemaSummariesController.getSummaries(ctx.req, ctx.res, ctx.next)

      expect(ctx.next).to.have.been.calledWith(error)
    })
  })

  describe('updateSummary', function () {
    beforeEach(function (ctx) {
      ctx.req.params = {
        project_id: new ObjectId().toString(),
        doc_id: new ObjectId().toString(),
        paragraph_id: 'para-123',
      }
      ctx.req.body = {
        summary: 'Updated summary',
        sectionTitle: 'Methods',
        sectionLevel: 2,
        language: 'en',
        from: 0,
        to: 150,
      }
    })

    it('should update a summary', async function (ctx) {
      ctx.SchemaSummaryHandler.promises.upsertSummary.resolves(ctx.mockSummary)

      await ctx.SchemaSummariesController.updateSummary(ctx.req, ctx.res, ctx.next)

      expect(ctx.SchemaSummaryHandler.promises.upsertSummary).to.have.been.calledWith(
        ctx.req.params.project_id,
        ctx.req.params.doc_id,
        ctx.req.params.paragraph_id,
        sinon.match({
          summary: ctx.req.body.summary,
          sectionTitle: ctx.req.body.sectionTitle,
          sectionLevel: ctx.req.body.sectionLevel,
          language: ctx.req.body.language,
          from: ctx.req.body.from,
          to: ctx.req.body.to,
          status: 'completed',
          syncStatus: 'source_stale',
        })
      )
      expect(ctx.res.json).to.have.been.calledWith({ summary: ctx.mockSummary })
      expect(ctx.next).to.not.have.been.called
    })

    it('should handle missing optional fields with defaults', async function (ctx) {
      ctx.req.body = {
        summary: '',
        sectionTitle: 'Results',
      }
      ctx.SchemaSummaryHandler.promises.upsertSummary.resolves(ctx.mockSummary)

      await ctx.SchemaSummariesController.updateSummary(ctx.req, ctx.res, ctx.next)

      expect(ctx.SchemaSummaryHandler.promises.upsertSummary).to.have.been.calledWith(
        sinon.match.any,
        sinon.match.any,
        sinon.match.any,
        sinon.match({
          summary: '',
          sectionTitle: 'Results',
          language: 'en',
          from: 0,
          to: 0,
          status: 'completed',
        })
      )
    })

    it('should pass errors to next middleware', async function (ctx) {
      const error = new Error('Update failed')
      ctx.SchemaSummaryHandler.promises.upsertSummary.rejects(error)

      await ctx.SchemaSummariesController.updateSummary(ctx.req, ctx.res, ctx.next)

      expect(ctx.next).to.have.been.calledWith(error)
    })
  })

  describe('deleteSummary', function () {
    beforeEach(function (ctx) {
      ctx.req.params = {
        project_id: new ObjectId().toString(),
        doc_id: new ObjectId().toString(),
        paragraph_id: 'para-123',
      }
    })

    it('should delete a summary', async function (ctx) {
      ctx.SchemaSummaryHandler.promises.deleteSummary.resolves()

      await ctx.SchemaSummariesController.deleteSummary(ctx.req, ctx.res, ctx.next)

      expect(ctx.SchemaSummaryHandler.promises.deleteSummary).to.have.been.calledWith(
        ctx.req.params.doc_id,
        ctx.req.params.paragraph_id
      )
      expect(ctx.res.json).to.have.been.calledWith({ success: true })
      expect(ctx.next).to.not.have.been.called
    })

    it('should pass errors to next middleware', async function (ctx) {
      const error = new Error('Delete failed')
      ctx.SchemaSummaryHandler.promises.deleteSummary.rejects(error)

      await ctx.SchemaSummariesController.deleteSummary(ctx.req, ctx.res, ctx.next)

      expect(ctx.next).to.have.been.calledWith(error)
    })
  })

})
