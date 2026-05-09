export function buildSummaryPrompt({ paragraphText, sectionTitle, language }) {
  return `You are an academic writing assistant. Generate a concise summary (2-3 sentences) of the following paragraph from an academic document.

Section: ${sectionTitle}
Language: ${language}

Paragraph:
${paragraphText}

Provide only the summary, no additional commentary.`
}

export function buildDocumentFromSummaryPrompt({ summary, sectionTitle }) {
  return `You are an academic writing assistant. Based on this summary, generate the original paragraph content that would have produced this summary.

Section: ${sectionTitle}

Summary:
${summary}

Generate a well-structured academic paragraph that matches this summary. Use appropriate academic language and structure.`
}
