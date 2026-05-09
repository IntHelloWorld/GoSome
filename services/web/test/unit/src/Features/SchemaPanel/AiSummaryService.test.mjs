import { expect, vi, describe, it, beforeEach, afterEach } from 'vitest'
import sinon from 'sinon'

const MODULE_PATH = '../../../../../app/src/Features/SchemaPanel/AiSummaryService.mjs'

describe('AiSummaryService', function () {
  beforeEach(async function (ctx) {
    ctx.mockOpenAIClient = sinon.stub().returns('mock-model')
    ctx.mockCreateOpenAI = sinon.stub().returns(ctx.mockOpenAIClient)
    ctx.mockGenerateText = sinon.stub()
    ctx.mockStreamText = sinon.stub()
    ctx.mockLogger = {
      error: sinon.stub(),
    }

    ctx.Settings = {
      ai: {
        enabled: true,
        apiKey: 'test-api-key',
        baseUrl: 'https://api.test.com/v1',
        model: 'test-model',
      },
    }

    vi.doMock('ai', () => ({
      generateText: ctx.mockGenerateText,
      streamText: ctx.mockStreamText,
    }))

    vi.doMock('@ai-sdk/openai', () => ({
      createOpenAI: ctx.mockCreateOpenAI,
    }))

    vi.doMock('@overleaf/settings', () => ({
      default: ctx.Settings,
    }))

    vi.doMock('@overleaf/logger', () => ({
      default: ctx.mockLogger,
    }))

    ctx.AiSummaryService = await import(MODULE_PATH)
  })

  afterEach(function () {
    vi.resetModules()
    sinon.restore()
  })

  describe('generateSummary', function () {
    it('should generate a summary using AI', async function (ctx) {
      const paragraphText = 'This is a test paragraph for summarization.'
      const sectionTitle = 'Introduction'
      const language = 'en'
      const expectedSummary = 'This is a generated summary.'

      ctx.mockGenerateText.resolves({ text: expectedSummary })

      const result = await ctx.AiSummaryService.generateSummary(
        paragraphText,
        sectionTitle,
        language
      )

      expect(ctx.mockCreateOpenAI).to.have.been.calledWith({
        apiKey: ctx.Settings.ai.apiKey,
        baseURL: ctx.Settings.ai.baseUrl,
      })
      expect(ctx.mockOpenAIClient).to.have.been.calledWith(ctx.Settings.ai.model)
      expect(ctx.mockGenerateText).to.have.been.calledWith(
        sinon.match({
          model: 'mock-model',
          prompt: sinon.match.string,
        })
      )
      expect(result).to.equal(expectedSummary)
    })

    it('should use default language when not provided', async function (ctx) {
      const paragraphText = 'Test paragraph'
      const sectionTitle = 'Methods'
      const expectedSummary = 'Generated summary'

      ctx.mockGenerateText.resolves({ text: expectedSummary })

      await ctx.AiSummaryService.generateSummary(paragraphText, sectionTitle)

      expect(ctx.mockGenerateText).to.have.been.calledWith(
        sinon.match({
          prompt: sinon.match('Language: en'),
        })
      )
    })

    it('should trim the result text', async function (ctx) {
      const paragraphText = 'Test paragraph'
      const sectionTitle = 'Results'
      const language = 'en'
      const expectedSummary = 'Trimmed summary'

      ctx.mockGenerateText.resolves({ text: `  ${expectedSummary}  ` })

      const result = await ctx.AiSummaryService.generateSummary(
        paragraphText,
        sectionTitle,
        language
      )

      expect(result).to.equal(expectedSummary)
    })

    it('should throw error when AI is disabled', async function (ctx) {
      ctx.Settings.ai.enabled = false
      vi.doMock('@overleaf/settings', () => ({
        default: ctx.Settings,
      }))

      const AiSummaryServiceDisabled = await import(MODULE_PATH)

      await expect(
        AiSummaryServiceDisabled.generateSummary('text', 'title', 'en')
      ).to.be.rejectedWith('AI features are not enabled')
    })

    it('should throw error when API key is not configured', async function (ctx) {
      ctx.Settings.ai.apiKey = null
      vi.doMock('@overleaf/settings', () => ({
        default: ctx.Settings,
      }))

      const AiSummaryServiceNoKey = await import(MODULE_PATH)

      await expect(
        AiSummaryServiceNoKey.generateSummary('text', 'title', 'en')
      ).to.be.rejectedWith('AI API key is not configured')
    })

    it('should handle AI generation errors', async function (ctx) {
      const paragraphText = 'Test paragraph'
      const sectionTitle = 'Discussion'
      const language = 'en'
      const error = new Error('AI service unavailable')

      ctx.mockGenerateText.rejects(error)

      await expect(
        ctx.AiSummaryService.generateSummary(paragraphText, sectionTitle, language)
      ).to.be.rejectedWith('Failed to generate summary. Please try again.')

      expect(ctx.mockLogger.error).to.have.been.calledWith(
        sinon.match({
          err: error,
          sectionTitle,
          language,
        }),
        'Failed to generate AI summary'
      )
    })
  })

  describe('generateDocument', function () {
    it('should generate document content from summary using AI', async function (ctx) {
      const summary = 'This is a summary to expand.'
      const sectionTitle = 'Conclusion'
      const expectedDocument = 'This is the generated document content.'

      ctx.mockGenerateText.resolves({ text: expectedDocument })

      const result = await ctx.AiSummaryService.generateDocument(summary, sectionTitle)

      expect(ctx.mockCreateOpenAI).to.have.been.calledWith({
        apiKey: ctx.Settings.ai.apiKey,
        baseURL: ctx.Settings.ai.baseUrl,
      })
      expect(ctx.mockOpenAIClient).to.have.been.calledWith(ctx.Settings.ai.model)
      expect(ctx.mockGenerateText).to.have.been.calledWith(
        sinon.match({
          model: 'mock-model',
          prompt: sinon.match.string,
        })
      )
      expect(result).to.equal(expectedDocument)
    })

    it('should trim the result text', async function (ctx) {
      const summary = 'Test summary'
      const sectionTitle = 'Results'
      const expectedDocument = 'Generated content'

      ctx.mockGenerateText.resolves({ text: `  ${expectedDocument}  ` })

      const result = await ctx.AiSummaryService.generateDocument(summary, sectionTitle)

      expect(result).to.equal(expectedDocument)
    })

    it('should throw error when AI is disabled', async function (ctx) {
      ctx.Settings.ai.enabled = false
      vi.doMock('@overleaf/settings', () => ({
        default: ctx.Settings,
      }))

      const AiSummaryServiceDisabled = await import(MODULE_PATH)

      await expect(
        AiSummaryServiceDisabled.generateDocument('summary', 'title')
      ).to.be.rejectedWith('AI features are not enabled')
    })

    it('should throw error when API key is not configured', async function (ctx) {
      ctx.Settings.ai.apiKey = null
      vi.doMock('@overleaf/settings', () => ({
        default: ctx.Settings,
      }))

      const AiSummaryServiceNoKey = await import(MODULE_PATH)

      await expect(
        AiSummaryServiceNoKey.generateDocument('summary', 'title')
      ).to.be.rejectedWith('AI API key is not configured')
    })

    it('should handle AI generation errors', async function (ctx) {
      const summary = 'Test summary'
      const sectionTitle = 'Methods'
      const error = new Error('AI service unavailable')

      ctx.mockGenerateText.rejects(error)

      await expect(
        ctx.AiSummaryService.generateDocument(summary, sectionTitle)
      ).to.be.rejectedWith('Failed to generate document. Please try again.')

      expect(ctx.mockLogger.error).to.have.been.calledWith(
        sinon.match({
          err: error,
          sectionTitle,
        }),
        'Failed to generate document from summary'
      )
    })
  })

  describe('generateSummaryStream', function () {
    it('should generate a summary stream using AI', async function (ctx) {
      const paragraphText = 'This is a test paragraph for summarization.'
      const sectionTitle = 'Introduction'
      const language = 'en'
      const customConfig = { abortSignal: {} }
      const expectedStream = { textStream: {} }

      ctx.mockStreamText.resolves(expectedStream)

      const result = await ctx.AiSummaryService.generateSummaryStream(
        paragraphText,
        sectionTitle,
        language,
        customConfig
      )

      expect(ctx.mockCreateOpenAI).to.have.been.calledWith({
        apiKey: ctx.Settings.ai.apiKey,
        baseURL: ctx.Settings.ai.baseUrl,
      })
      expect(ctx.mockOpenAIClient).to.have.been.calledWith(ctx.Settings.ai.model)
      expect(ctx.mockStreamText).to.have.been.calledWith(
        sinon.match({
          model: 'mock-model',
          prompt: sinon.match.string,
          abortSignal: customConfig.abortSignal,
        })
      )
      expect(result).to.equal(expectedStream)
    })

    it('should handle AI generation stream errors', async function (ctx) {
      const paragraphText = 'Test paragraph'
      const sectionTitle = 'Discussion'
      const language = 'en'
      const error = new Error('AI service stream unavailable')

      ctx.mockStreamText.rejects(error)

      await expect(
        ctx.AiSummaryService.generateSummaryStream(paragraphText, sectionTitle, language, {})
      ).to.be.rejectedWith('Failed to start summary stream. Please try again.')

      expect(ctx.mockLogger.error).to.have.been.calledWith(
        sinon.match({
          err: error,
          sectionTitle,
          language,
        }),
        'Failed to generate AI summary stream'
      )
    })
  })

  describe('generateDocumentStream', function () {
    it('should generate document stream from summary using AI', async function (ctx) {
      const summary = 'This is a summary to expand.'
      const sectionTitle = 'Conclusion'
      const customConfig = { abortSignal: {} }
      const expectedStream = { textStream: {} }

      ctx.mockStreamText.resolves(expectedStream)

      const result = await ctx.AiSummaryService.generateDocumentStream(summary, sectionTitle, customConfig)

      expect(ctx.mockCreateOpenAI).to.have.been.calledWith({
        apiKey: ctx.Settings.ai.apiKey,
        baseURL: ctx.Settings.ai.baseUrl,
      })
      expect(ctx.mockOpenAIClient).to.have.been.calledWith(ctx.Settings.ai.model)
      expect(ctx.mockStreamText).to.have.been.calledWith(
        sinon.match({
          model: 'mock-model',
          prompt: sinon.match.string,
          abortSignal: customConfig.abortSignal,
        })
      )
      expect(result).to.equal(expectedStream)
    })

    it('should handle AI generation stream errors', async function (ctx) {
      const summary = 'Test summary'
      const sectionTitle = 'Methods'
      const error = new Error('AI service stream unavailable')

      ctx.mockStreamText.rejects(error)

      await expect(
        ctx.AiSummaryService.generateDocumentStream(summary, sectionTitle, {})
      ).to.be.rejectedWith('Failed to start document stream. Please try again.')

      expect(ctx.mockLogger.error).to.have.been.calledWith(
        sinon.match({
          err: error,
          sectionTitle,
        }),
        'Failed to generate document stream from summary'
      )
    })
  })
})
