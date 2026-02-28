import { vi, expect } from 'vitest'
import sinon from 'sinon'
import mongodb from 'mongodb-legacy'

const { ObjectId } = mongodb

const MODULE_PATH = '../../../../app/src/Features/SchemaPanel/SchemaSummaryHandler'

describe('SchemaSummaryHandler', function () {
  beforeEach(async function (ctx) {
    ctx.docId = new ObjectId()
    ctx.paragraphId = 'para-123'
    ctx.projectId = new ObjectId()
    
    ctx.mockSummary = {
      _id: new ObjectId(),
      docId: ctx.docId,
      paragraphId: ctx.paragraphId,
      projectId: ctx.projectId,
      from: 0,
      to: 100,
      summary: 'Test summary',
      sectionTitle: 'Introduction',
      sectionLevel: 1,
      status: 'completed',
      language: 'en',
      createdAt: new Date(),
      updatedAt: new Date(),
    }

    ctx.SchemaSummaryModel = {
      findOne: sinon.stub().returns({
        exec: sinon.stub().resolves(null),
      }),
      find: sinon.stub().returns({
        exec: sinon.stub().resolves([]),
      }),
      findOneAndUpdate: sinon.stub().returns({
        exec: sinon.stub().resolves(null),
      }),
      updateOne: sinon.stub().returns({
        exec: sinon.stub().resolves({ modifiedCount: 1 }),
      }),
      deleteOne: sinon.stub().returns({
        exec: sinon.stub().resolves({ deletedCount: 1 }),
      }),
    }

    vi.doMock('../../../../app/src/models/SchemaSummary', () => ({
      SchemaSummary: ctx.SchemaSummaryModel,
    }))

    ctx.SchemaSummaryHandler = (await import(MODULE_PATH)).default
  })

  afterEach(function () {
    vi.resetModules()
  })

  describe('getSummary', function () {
    it('should return a summary when found', async function (ctx) {
      ctx.SchemaSummaryModel.findOne().exec.resolves(ctx.mockSummary)

      const result = await ctx.SchemaSummaryHandler.promises.getSummary(
        ctx.docId,
        ctx.paragraphId
      )

      expect(result).to.deep.equal(ctx.mockSummary)
      expect(ctx.SchemaSummaryModel.findOne).to.have.been.calledWith({
        docId: ctx.docId,
        paragraphId: ctx.paragraphId,
      })
    })

    it('should return null when not found', async function (ctx) {
      ctx.SchemaSummaryModel.findOne().exec.resolves(null)

      const result = await ctx.SchemaSummaryHandler.promises.getSummary(
        ctx.docId,
        ctx.paragraphId
      )

      expect(result).to.be.null
    })

    it('should handle errors', async function (ctx) {
      const error = new Error('Database error')
      ctx.SchemaSummaryModel.findOne().exec.rejects(error)

      await expect(
        ctx.SchemaSummaryHandler.promises.getSummary(ctx.docId, ctx.paragraphId)
      ).to.be.rejectedWith('Database error')
    })
  })

  describe('getSummariesForDoc', function () {
    it('should return all summaries for a document', async function (ctx) {
      const summaries = [
        { ...ctx.mockSummary, paragraphId: 'para-1' },
        { ...ctx.mockSummary, paragraphId: 'para-2' },
      ]
      ctx.SchemaSummaryModel.find().exec.resolves(summaries)

      const result =
        await ctx.SchemaSummaryHandler.promises.getSummariesForDoc(ctx.docId)

      expect(result).to.deep.equal(summaries)
      expect(ctx.SchemaSummaryModel.find).to.have.been.calledWith({
        docId: ctx.docId,
      })
    })

    it('should return empty array when no summaries exist', async function (ctx) {
      ctx.SchemaSummaryModel.find().exec.resolves([])

      const result =
        await ctx.SchemaSummaryHandler.promises.getSummariesForDoc(ctx.docId)

      expect(result).to.deep.equal([])
    })

    it('should handle errors', async function (ctx) {
      const error = new Error('Database error')
      ctx.SchemaSummaryModel.find().exec.rejects(error)

      await expect(
        ctx.SchemaSummaryHandler.promises.getSummariesForDoc(ctx.docId)
      ).to.be.rejectedWith('Database error')
    })
  })

  describe('upsertSummary', function () {
    it('should create a new summary when not exists', async function (ctx) {
      const data = {
        projectId: ctx.projectId,
        from: 0,
        to: 100,
        summary: 'New summary',
      }
      const createdSummary = { ...ctx.mockSummary, ...data }
      ctx.SchemaSummaryModel.findOneAndUpdate().exec.resolves(createdSummary)

      const result = await ctx.SchemaSummaryHandler.promises.upsertSummary(
        ctx.docId,
        ctx.paragraphId,
        data
      )

      expect(result).to.deep.equal(createdSummary)
      expect(ctx.SchemaSummaryModel.findOneAndUpdate).to.have.been.calledWith(
        { docId: ctx.docId, paragraphId: ctx.paragraphId },
        {
          $set: {
            ...data,
            docId: ctx.docId,
            paragraphId: ctx.paragraphId,
          },
        },
        { upsert: true, new: true }
      )
    })

    it('should update existing summary', async function (ctx) {
      const data = {
        projectId: ctx.projectId,
        from: 0,
        to: 150,
        summary: 'Updated summary',
      }
      const updatedSummary = { ...ctx.mockSummary, ...data }
      ctx.SchemaSummaryModel.findOneAndUpdate().exec.resolves(updatedSummary)

      const result = await ctx.SchemaSummaryHandler.promises.upsertSummary(
        ctx.docId,
        ctx.paragraphId,
        data
      )

      expect(result).to.deep.equal(updatedSummary)
    })

    it('should handle errors', async function (ctx) {
      const error = new Error('Database error')
      ctx.SchemaSummaryModel.findOneAndUpdate().exec.rejects(error)

      await expect(
        ctx.SchemaSummaryHandler.promises.upsertSummary(ctx.docId, ctx.paragraphId, {
          projectId: ctx.projectId,
          from: 0,
          to: 100,
        })
      ).to.be.rejectedWith('Database error')
    })
  })

  describe('updateSummary', function () {
    it('should update the summary field', async function (ctx) {
      const newSummary = 'Updated summary text'
      ctx.SchemaSummaryModel.updateOne().exec.resolves({ modifiedCount: 1 })

      const result = await ctx.SchemaSummaryHandler.promises.updateSummary(
        ctx.docId,
        ctx.paragraphId,
        newSummary
      )

      expect(result).to.exist
      expect(ctx.SchemaSummaryModel.updateOne).to.have.been.calledWith(
        {
          docId: ctx.docId,
          paragraphId: ctx.paragraphId,
        },
        {
          $set: {
            summary: newSummary,
          },
        }
      )
    })

    it('should handle update with no modifications', async function (ctx) {
      ctx.SchemaSummaryModel.updateOne().exec.resolves({ modifiedCount: 0 })

      const result = await ctx.SchemaSummaryHandler.promises.updateSummary(
        ctx.docId,
        ctx.paragraphId,
        'Same summary'
      )

      expect(result).to.exist
    })

    it('should handle errors', async function (ctx) {
      const error = new Error('Database error')
      ctx.SchemaSummaryModel.updateOne().exec.rejects(error)

      await expect(
        ctx.SchemaSummaryHandler.promises.updateSummary(
          ctx.docId,
          ctx.paragraphId,
          'New summary'
        )
      ).to.be.rejectedWith('Database error')
    })
  })

  describe('deleteSummary', function () {
    it('should delete a summary', async function (ctx) {
      ctx.SchemaSummaryModel.deleteOne().exec.resolves({ deletedCount: 1 })

      await ctx.SchemaSummaryHandler.promises.deleteSummary(
        ctx.docId,
        ctx.paragraphId
      )

      expect(ctx.SchemaSummaryModel.deleteOne).to.have.been.calledWith({
        docId: ctx.docId,
        paragraphId: ctx.paragraphId,
      })
    })

    it('should handle deletion when not found', async function (ctx) {
      ctx.SchemaSummaryModel.deleteOne().exec.resolves({ deletedCount: 0 })

      await ctx.SchemaSummaryHandler.promises.deleteSummary(
        ctx.docId,
        ctx.paragraphId
      )

      expect(ctx.SchemaSummaryModel.deleteOne().exec).to.have.been.called
    })

    it('should handle errors', async function (ctx) {
      const error = new Error('Database error')
      ctx.SchemaSummaryModel.deleteOne().exec.rejects(error)

      await expect(
        ctx.SchemaSummaryHandler.promises.deleteSummary(ctx.docId, ctx.paragraphId)
      ).to.be.rejectedWith('Database error')
    })
  })
})
