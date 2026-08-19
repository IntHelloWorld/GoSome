import type { ExtractedParagraph } from '@/features/block-structure'
import type { AppIconName } from '@/shared/components/app-icon'

/**
 * Get icon for paragraph type
 */
export function getParagraphIcon(paragraph: ExtractedParagraph): AppIconName {
  if (paragraph.type === 'environment') {
    const envType = paragraph.environmentType?.toLowerCase() || ''

    if (envType === 'figure') return 'image'
    if (envType === 'table') return 'table_chart'
    if (envType === 'algorithm' || envType === 'algorithmic') return 'functions'

    // Other environments
    return 'inventory_2'
  }

  // Regular paragraphs
  return 'description'
}
