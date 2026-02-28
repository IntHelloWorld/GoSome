import type { ExtractedParagraph } from '../types/schema-summary'

/**
 * Get icon for paragraph type
 */
export function getParagraphIcon(paragraph: ExtractedParagraph): string {
  if (paragraph.type === 'environment') {
    const envType = paragraph.environmentType?.toLowerCase() || ''
    
    if (envType === 'figure') return '🖼️'
    if (envType === 'table') return '📊'
    if (envType === 'algorithm' || envType === 'algorithmic') return '🔢'
    
    // Other environments
    return '📋'
  }
  
  // Regular paragraphs
  return '📄'
}
