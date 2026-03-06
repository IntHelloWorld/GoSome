import { generateText, streamText } from 'ai'
import { createOpenAI } from '@ai-sdk/openai'
import Settings from '@overleaf/settings'
import logger from '@overleaf/logger'

/**
 * Creates an OpenAI client configured with Settings.ai and optional custom config
 * @param {object} [aiConfig] - Optional custom AI configuration
 * @returns {object|null} OpenAI client or null if AI is disabled
 */
function createAiClient(aiConfig) {
  if (!Settings.ai?.enabled) {
    return null
  }

  return createOpenAI({
    apiKey: aiConfig?.apiKey || Settings.ai.apiKey,
    baseURL: aiConfig?.baseUrl || Settings.ai.baseUrl,
  })
}

/**
 * Generates a concise summary of a paragraph using AI
 * @param {string} paragraphText - The paragraph text to summarize
 * @param {string} sectionTitle - The title of the section containing the paragraph
 * @param {string} language - The language code (e.g., 'en', 'zh')
 * @returns {Promise<string>} The generated summary
 */
export async function generateSummary(paragraphText, sectionTitle, language) {
  if (!Settings.ai?.enabled) {
    throw new Error('AI features are not enabled')
  }

  if (!Settings.ai?.apiKey) {
    throw new Error('AI API key is not configured')
  }

  try {
    const openai = createAiClient()
    const model = openai(Settings.ai.model)

    const result = await generateText({
      model,
      prompt: `You are an academic writing assistant. Generate a concise summary (2-3 sentences) of the following paragraph from an academic document.

Section: ${sectionTitle}
Language: ${language}

Paragraph:
${paragraphText}

Provide only the summary, no additional commentary.`,
    })

    return result.text.trim()
  } catch (error) {
    logger.error(
      { err: error, sectionTitle, language },
      'Failed to generate AI summary'
    )
    throw new Error('Failed to generate summary. Please try again.')
  }
}

/**
 * Generates a concise summary of a paragraph using AI, and returns a stream
 * @param {string} paragraphText - The paragraph text to summarize
 * @param {string} sectionTitle - The title of the section containing the paragraph
 * @param {string} language - The language code (e.g., 'en', 'zh')
 * @param {object} customConfig - Optional config containing abortSignal
 * @returns {Promise<object>} The stream result
 */
export async function generateSummaryStream(paragraphText, sectionTitle, language, customConfig) {
  if (!Settings.ai?.enabled) {
    throw new Error('AI features are not enabled')
  }

  if (!Settings.ai?.apiKey) {
    throw new Error('AI API key is not configured')
  }

  try {
    const openai = createAiClient(customConfig?.aiConfig)
    const modelName = customConfig?.aiConfig?.model || Settings.ai.model
    const model = openai(modelName)

    const result = await streamText({
      model,
      prompt: `You are an academic writing assistant. Generate a concise summary (2-3 sentences) of the following paragraph from an academic document.

Section: ${sectionTitle}
Language: ${language}

Paragraph:
${paragraphText}

Provide only the summary, no additional commentary.`,
      abortSignal: customConfig?.abortSignal,
    })

    return result
  } catch (error) {
    logger.error(
      { err: error, sectionTitle, language },
      'Failed to generate AI summary stream'
    )
    throw new Error('Failed to start summary stream. Please try again.')
  }
}

/**
 * Generates document content from a summary using AI
 * @param {string} summary - The summary to expand into document content
 * @param {string} sectionTitle - The title of the section
 * @returns {Promise<string>} The generated document content
 */
export async function generateDocument(summary, sectionTitle) {
  if (!Settings.ai?.enabled) {
    throw new Error('AI features are not enabled')
  }

  if (!Settings.ai?.apiKey) {
    throw new Error('AI API key is not configured')
  }

  try {
    const openai = createAiClient()
    const model = openai(Settings.ai.model)

    const result = await generateText({
      model,
      prompt: `You are an academic writing assistant. Based on this summary, generate the original paragraph content that would have produced this summary.

Section: ${sectionTitle}

Summary:
${summary}

Generate a well-structured academic paragraph that matches this summary. Use appropriate academic language and structure.`,
    })

    return result.text.trim()
  } catch (error) {
    logger.error(
      { err: error, sectionTitle },
      'Failed to generate document from summary'
    )
    throw new Error('Failed to generate document. Please try again.')
  }
}

/**
 * Generates document content from a summary using AI, and returns a stream
 * @param {string} summary - The summary to expand into document content
 * @param {string} sectionTitle - The title of the section
 * @param {object} customConfig - Optional config containing abortSignal
 * @returns {Promise<object>} The stream result
 */
export async function generateDocumentStream(summary, sectionTitle, customConfig) {
  if (!Settings.ai?.enabled) {
    throw new Error('AI features are not enabled')
  }

  if (!Settings.ai?.apiKey) {
    throw new Error('AI API key is not configured')
  }

  try {
    const openai = createAiClient(customConfig?.aiConfig)
    const modelName = customConfig?.aiConfig?.model || Settings.ai.model
    const model = openai(modelName)

    const result = await streamText({
      model,
      prompt: `You are an academic writing assistant. Based on this summary, generate the original paragraph content that would have produced this summary.

Section: ${sectionTitle}

Summary:
${summary}

Generate a well-structured academic paragraph that matches this summary. Use appropriate academic language and structure.`,
      abortSignal: customConfig?.abortSignal,
    })

    return result
  } catch (error) {
    logger.error(
      { err: error, sectionTitle },
      'Failed to generate document stream from summary'
    )
    throw new Error('Failed to start document stream. Please try again.')
  }
}

export default {
  generateSummary,
  generateSummaryStream,
  generateDocument,
  generateDocumentStream,
}
