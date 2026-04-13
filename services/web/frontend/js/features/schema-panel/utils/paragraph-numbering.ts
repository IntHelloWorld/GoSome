import type { ExtractedParagraph } from '../types/extracted-paragraph'

export interface ParagraphNumbering {
  prefix: string
  number: number
}

/**
 * Get paragraph type prefix for numbering
 */
function getParagraphTypePrefix(paragraph: ExtractedParagraph): string {
  if (paragraph.type === 'environment') {
    const envType = paragraph.environmentType?.toLowerCase() || ''
    
    if (envType === 'figure') return 'F'
    if (envType === 'table') return 'T'
    if (envType === 'algorithm' || envType === 'algorithmic') return 'A'
    
    // Other environments use 'E'
    return 'E'
  }
  
  // Regular paragraphs use 'P'
  return 'P'
}

/**
 * Calculate paragraph numbers by type within the document
 * Returns a map of paragraph ID to numbering info
 */
export function calculateParagraphNumbering(
  paragraphs: ExtractedParagraph[]
): Map<string, ParagraphNumbering> {
  const numberingMap = new Map<string, ParagraphNumbering>()
  
  // Counters for each type
  const counters: Record<string, number> = {}
  
  paragraphs.forEach((paragraph) => {
    const prefix = getParagraphTypePrefix(paragraph)
    
    // Initialize counter if needed
    if (counters[prefix] === undefined) {
      counters[prefix] = 0
    }
    
    // Increment counter
    counters[prefix]++
    
    // Store numbering info
    numberingMap.set(paragraph.id, {
      prefix,
      number: counters[prefix],
    })
  })
  
  return numberingMap
}

/**
 * Format paragraph number for display (e.g., "P1", "F2")
 */
export function formatParagraphNumber(numbering: ParagraphNumbering): string {
  return `${numbering.prefix}${numbering.number}`
}
