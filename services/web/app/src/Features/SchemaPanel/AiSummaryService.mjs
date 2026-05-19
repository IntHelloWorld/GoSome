import logger from '@overleaf/logger'
import { generateAiText, streamAiText } from '../AI/AiService.mjs'
import {
  buildDocumentFromSummaryPrompt,
  buildSummaryPrompt,
} from './SchemaPanelPrompts.mjs'

function getResponseText(response) {
  if (typeof response?.output_text === 'string') {
    return response.output_text
  }

  return Array.isArray(response?.output)
    ? response.output
        .flatMap(item => (Array.isArray(item.content) ? item.content : []))
        .filter(
          part => part.type === 'output_text' && typeof part.text === 'string'
        )
        .map(part => part.text)
        .join('')
    : ''
}

function getStreamTextDelta(event) {
  if (event?.type === 'response.output_text.delta') {
    return event.delta
  }

  return ''
}

function toTextStreamResult(openaiStream) {
  const encoder = new TextEncoder()
  let text = ''
  let started = false

  let resolveText
  let rejectText
  const textPromise = new Promise((resolve, reject) => {
    resolveText = resolve
    rejectText = reject
  })

  const stream = new ReadableStream({
    async start(controller) {
      started = true
      try {
        for await (const event of openaiStream) {
          const delta = getStreamTextDelta(event)
          if (!delta) {
            continue
          }

          text += delta
          controller.enqueue(encoder.encode(delta))
        }
        controller.close()
        resolveText(text)
      } catch (error) {
        controller.error(error)
        rejectText(error)
      }
    },
  })

  return {
    get text() {
      if (!started) {
        stream.getReader().read().catch(() => {})
      }
      return textPromise
    },
    toTextStreamResponse() {
      return new Response(stream)
    },
  }
}

/**
 * Generates a concise summary of a paragraph using AI
 * @param {string} paragraphText - The paragraph text to summarize
 * @param {string} sectionTitle - The title of the section containing the paragraph
 * @param {string} language - The language code (e.g., 'en', 'zh')
 * @returns {Promise<string>} The generated summary
 */
export async function generateSummary(paragraphText, sectionTitle, language, customConfig) {
  try {
    const result = await generateAiText({
      aiConfig: customConfig,
      prompt: buildSummaryPrompt({ paragraphText, sectionTitle, language }),
    })

    return getResponseText(result).trim()
  } catch (error) {
    logger.error(
      { err: error, sectionTitle, language },
      'Failed to generate AI summary'
    )
    throw new Error('Failed to generate summary. Please try again.')
  }
}

/**
 * Generates document content from a summary using AI
 * @param {string} summary - The summary to expand into document content
 * @param {string} sectionTitle - The title of the section
 * @returns {Promise<string>} The generated document content
 */
export async function generateDocument(summary, sectionTitle, customConfig) {
  try {
    const result = await generateAiText({
      aiConfig: customConfig,
      prompt: buildDocumentFromSummaryPrompt({ summary, sectionTitle }),
    })

    return getResponseText(result).trim()
  } catch (error) {
    logger.error(
      { err: error, sectionTitle },
      'Failed to generate document from summary'
    )
    throw new Error('Failed to generate document. Please try again.')
  }
}

/**
 * Generates a concise summary of a paragraph using AI, and returns a stream
 * @param {string} paragraphText - The paragraph text to summarize
 * @param {string} sectionTitle - The title of the section containing the paragraph
 * @param {string} language - The language code (e.g., 'en', 'zh')
 * @param {object} customConfig - Optional config containing abortSignal and AI config
 * @returns {Promise<object>} The stream result
 */
export async function generateSummaryStream(paragraphText, sectionTitle, language, customConfig) {
  try {
    const result = await streamAiText({
      aiConfig: customConfig?.aiConfig,
      prompt: buildSummaryPrompt({ paragraphText, sectionTitle, language }),
      abortSignal: customConfig?.abortSignal,
    })

    return toTextStreamResult(result)
  } catch (error) {
    logger.error(
      { err: error, sectionTitle, language },
      'Failed to generate AI summary stream'
    )
    throw new Error('Failed to start summary stream. Please try again.')
  }
}

/**
 * Generates document content from a summary using AI, and returns a stream
 * @param {string} summary - The summary to expand into document content
 * @param {string} sectionTitle - The title of the section
 * @param {object} customConfig - Optional config containing abortSignal and AI config
 * @returns {Promise<object>} The stream result
 */
export async function generateDocumentStream(summary, sectionTitle, customConfig) {
  try {
    const result = await streamAiText({
      aiConfig: customConfig?.aiConfig,
      prompt: buildDocumentFromSummaryPrompt({ summary, sectionTitle }),
      abortSignal: customConfig?.abortSignal,
    })

    return toTextStreamResult(result)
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
